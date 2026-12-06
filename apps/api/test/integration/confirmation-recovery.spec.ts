import { Harness, waitFor } from "../support/replica-set";
import { create, financial, http, alex, bea } from "../support/orders";
import { ClaimsRepository } from "../../src/confirmations/claims.repository";
import { Mailbox } from "../../src/confirmations/mailbox";
import { DeliveryWorker } from "../../src/confirmations/delivery.worker";
import { Clock } from "../../src/shared/clock";
import { Mongo } from "../../src/db/mongo.module";
describe("US2 V8 durable confirmation recovery", () => {
  let h: Harness;
  let workers: DeliveryWorker[] = [];
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => {
    for (const w of workers) await w.onModuleDestroy();
    workers = [];
    await h.close();
    delete process.env.MAILBOX_MODE;
  });
  const components = () => {
    const m = h.app.get(Mongo),
      c = h.app.get(Clock);
    return { claims: new ClaimsRepository(m, c), mailbox: new Mailbox(m, c) };
  };
  test("paused delivery, API restart, one receipt within 60 seconds of recovery", async () => {
    process.env.MAILBOX_MODE = "paused";
    const o = await create(h);
    const pay = await financial(h, o.reference);
    expect(pay.status).toBe(200);
    let { claims, mailbox } = components();
    let worker = new DeliveryWorker(claims, mailbox);
    await worker.tick();
    expect(await h.db.collection("mailbox").countDocuments()).toBe(0);
    expect(await h.db.collection("confirmations").countDocuments()).toBe(1);
    await h.restart();
    h.clock.advance(8000);
    process.env.MAILBOX_MODE = "deliver";
    ({ claims, mailbox } = components());
    worker = new DeliveryWorker(claims, mailbox);
    workers.push(worker);
    worker.onModuleInit();
    const elapsed = await waitFor(
      async () => (await h.db.collection("mailbox").countDocuments()) === 1,
      60000,
    );
    console.log("V8 recovery delivery ms", elapsed);
    expect(elapsed).toBeLessThanOrEqual(60000);
    const receipt = await h.db
      .collection("mailbox")
      .findOne({ _id: o.reference });
    expect(receipt).toMatchObject({
      recipient: "alex@example.test",
      paymentId: pay.body.id,
      checkout: o.checkout,
    });
  });
  test.each([false, true])(
    "abandoned claim after mailbox write=%s; stale token rejected",
    async (wrote) => {
      const o = await create(h);
      await financial(h, o.reference);
      let { claims, mailbox } = components();
      const old = await claims.claim();
      expect(old).not.toBeNull();
      if (wrote) await mailbox.deliver(old!.payload);
      // Simulate process termination with an unacknowledged claim and preserve the database.
      await h.restart();
      h.clock.advance(10001);
      ({ claims, mailbox } = components());
      const replacement = await claims.claim();
      expect(replacement!.leaseToken).not.toBe(old!.leaseToken);
      expect(await claims.delivered(old!)).toBe(false);
      await mailbox.deliver(replacement!.payload);
      expect(await claims.delivered(replacement!)).toBe(true);
      expect(await h.db.collection("mailbox").countDocuments()).toBe(1);
      expect(
        await h.db
          .collection("attempts")
          .countDocuments({ outcome: "succeeded" }),
      ).toBe(1);
      expect(
        (await h.db.collection("confirmations").findOne({ _id: o.reference }))!
          .state,
      ).toBe("delivered");
    },
  );
  test("GET /api/mailbox and OrderDetail.confirmation expose delivery progress with strict customer scoping", async () => {
    const emptyBox = await http(h)
      .get("/api/mailbox")
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(emptyBox.body).toEqual({ receipts: [] });
    expect(emptyBox.headers["cache-control"]).toBe("no-store");

    await http(h).get("/api/mailbox").expect(400);
    await http(h)
      .get("/api/mailbox")
      .set("X-Customer-Email", "unknown@example.test")
      .expect(404);

    process.env.MAILBOX_MODE = "paused";
    const o1 = await create(h);
    const beforePay = await http(h)
      .get(`/api/orders/${o1.reference}`)
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(beforePay.body.confirmation).toBeNull();

    const pay1 = await financial(h, o1.reference);
    expect(pay1.status).toBe(200);

    let { claims, mailbox } = components();
    const worker = new DeliveryWorker(claims, mailbox);
    await worker.tick();

    const pendingDetail = await http(h)
      .get(`/api/orders/${o1.reference}`)
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(pendingDetail.body.orderStatus).toBe("confirmed");
    expect(pendingDetail.body.paymentStatus).toBe("paid");
    expect(pendingDetail.body.confirmation).toMatchObject({
      status: "pending",
      recipient: alex,
      attemptCount: 1,
      deliveredAt: null,
      lastError: "Mailbox delivery paused",
    });
    expect(
      (await http(h).get("/api/mailbox").set("X-Customer-Email", alex)).body
        .receipts,
    ).toEqual([]);

    h.clock.advance(8000);
    process.env.MAILBOX_MODE = "deliver";
    await worker.tick();

    const deliveredDetail = await http(h)
      .get(`/api/orders/${o1.reference}`)
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(deliveredDetail.body.confirmation).toMatchObject({
      status: "delivered",
      recipient: alex,
      lastError: null,
    });
    expect(deliveredDetail.body.confirmation.deliveredAt).toEqual(
      expect.any(String),
    );

    h.clock.advance(5000);
    const o2 = await create(h);
    const pay2 = await financial(h, o2.reference);
    expect(pay2.status).toBe(200);
    await worker.tick();

    const alexBox = await http(h)
      .get("/api/mailbox")
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(alexBox.body.receipts).toHaveLength(2);
    expect(alexBox.body.receipts.map((r: { orderReference: string }) => r.orderReference)).toEqual([
      o2.reference,
      o1.reference,
    ]);
    expect(alexBox.body.receipts[1]).toMatchObject({
      orderReference: o1.reference,
      recipient: alex,
      subject: `Order confirmation ${o1.reference}`,
      paymentId: pay1.body.id,
      checkout: o1.checkout,
    });

    const beaBox = await http(h)
      .get("/api/mailbox")
      .set("X-Customer-Email", bea)
      .expect(200);
    expect(beaBox.body).toEqual({ receipts: [] });
  });
});
