import { Harness, waitFor } from "../support/replica-set";
import { create, one } from "../support/orders";
import { ExpiryWorker } from "../../src/workers/expiry.worker";
import { ExpireOrderService } from "../../src/orders/expire-order.service";
import { Clock } from "../../src/shared/clock";
import { Mongo } from "../../src/db/mongo.module";
describe("US2 V7 browser-independent expiry recovery", () => {
  let h: Harness;
  let workers: ExpiryWorker[] = [];
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => {
    for (const w of workers) await w.onModuleDestroy();
    workers = [];
    await h.close();
  });
  const start = () => {
    const w = new ExpiryWorker(
      h.app.get(Mongo),
      h.app.get(Clock),
      h.app.get(ExpireOrderService),
    );
    workers.push(w);
    w.onModuleInit();
    return w;
  };
  test("no browser traffic; expiry within five seconds of deadline", async () => {
    const o = await create(h, one());
    start();
    h.clock.advance(600000);
    const elapsed = await waitFor(
      async () =>
        (await h.db.collection("orders").findOne({ _id: o.reference }))!
          .orderStatus === "expired",
    );
    console.log("V7 deadline expiry ms", elapsed);
    expect(elapsed).toBeLessThanOrEqual(5000);
  });
  test("restart before deadline, recovery after deadline and competing workers", async () => {
    const o = await create(h, one());
    h.clock.advance(300000);
    await h.restart();
    expect(
      (await h.db
        .collection("orders")
        .findOne({ _id: o.reference }))!.expiresAt.toISOString(),
    ).toBe(o.expiresAt);
    h.clock.advance(300001);
    start();
    start();
    const elapsed = await waitFor(
      async () =>
        (await h.db.collection("orders").findOne({ _id: o.reference }))!
          .orderStatus === "expired",
    );
    console.log("V7 recovery expiry ms", elapsed);
    expect(elapsed).toBeLessThanOrEqual(5000);
    expect(
      (await h.db.collection("customers").findOne({ _id: "alex" as never }))!
        .abandonedOrdersCount,
    ).toBe(3);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(1);
  });
});
