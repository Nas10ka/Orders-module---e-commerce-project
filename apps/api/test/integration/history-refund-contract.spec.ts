import { Harness } from "../support/replica-set";
import { create, financial, http, alex, bea } from "../support/orders";
describe("US3 V9 refund and history contract", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test("empty and scoped history, strict refund shape and full amount", async () => {
    const empty = await http(h)
      .get("/api/orders")
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(empty.body).toEqual({ orders: [] });
    expect(empty.headers["cache-control"]).toBe("no-store");
    const o = await create(h);
    const pay = await financial(h, o.reference);
    const history = await http(h)
      .get("/api/orders")
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(history.body.orders[0]).toMatchObject({
      reference: o.reference,
      totalMinor: 5518,
      currency: "GBP",
      orderStatus: "confirmed",
      paymentStatus: "paid",
    });
    expect(
      (await http(h).get("/api/orders").set("X-Customer-Email", bea)).body
        .orders,
    ).toEqual([]);
    for (const body of [
      {},
      { simulate: "decline" },
      { simulate: "success", amountMinor: 100 },
      { simulate: "success", currency: "EUR" },
    ])
      await http(h)
        .post(`/api/orders/${o.reference}/refunds`)
        .set("X-Customer-Email", alex)
        .set("Idempotency-Key", "invalid")
        .send(body)
        .expect(400);
    await http(h)
      .post(`/api/orders/${o.reference}/refunds`)
      .set("X-Customer-Email", alex)
      .send({ simulate: "success" })
      .expect(400);
    const fail = await financial(h, o.reference, "refunds", "fail");
    expect(fail.body).toMatchObject({
      outcome: "failed",
      amountMinor: 5518,
      paymentId: pay.body.id,
    });
    const refund = await financial(h, o.reference, "refunds");
    expect(refund.body).toMatchObject({
      outcome: "succeeded",
      amountMinor: 5518,
      currency: "GBP",
      paymentId: pay.body.id,
    });
  });
});
