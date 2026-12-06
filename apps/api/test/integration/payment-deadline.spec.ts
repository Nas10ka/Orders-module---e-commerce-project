import { Harness } from "../support/replica-set";
import { create, financial, one } from "../support/orders";
import { ExpireOrderService } from "../../src/orders/expire-order.service";
import { MongoServerError } from "mongodb";
describe("US2 V6 locked payment deadlines", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test.each([599999, 600000, 600001])("decision at %i ms", async (ms) => {
    const o = await create(h, one());
    h.clock.advance(ms);
    const r = await financial(
      h,
      o.reference,
      "payments",
      "success",
      "boundary",
    );
    expect(r.status).toBe(ms < 600000 ? 200 : 409);
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ outcome: "succeeded" }),
    ).toBe(ms < 600000 ? 1 : 0);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(ms < 600000 ? 0 : 1);
    expect(await h.db.collection("confirmations").countDocuments()).toBe(
      ms < 600000 ? 1 : 0,
    );
    if (ms < 600000) {
      h.clock.advance(100);
      expect(
        (await financial(h, o.reference, "payments", "success", "boundary"))
          .body,
      ).toEqual(r.body);
    } else expect(r.body.code).toBe("ORDER_EXPIRED");
  });
  test("minute-nine decline preserves deadline and hold, retry once", async () => {
    const o = await create(h, one());
    h.clock.advance(540000);
    await financial(h, o.reference, "payments", "decline", "no");
    expect(
      (await h.db
        .collection("orders")
        .findOne({ _id: o.reference }))!.expiresAt.toISOString(),
    ).toBe(o.expiresAt);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(0);
    const results = await Promise.all([
      financial(h, o.reference),
      financial(h, o.reference),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ outcome: "succeeded" }),
    ).toBe(1);
  });
  test("payment versus expiry at equality", async () => {
    const o = await create(h, one());
    h.clock.advance(600000);
    const [pay] = await Promise.all([
      financial(h, o.reference),
      h.app.get(ExpireOrderService).expire(o.reference),
    ]);
    expect(pay.body.code).toBe("ORDER_EXPIRED");
    expect(
      (await h.db.collection("customers").findOne({ _id: "alex" as never }))!
        .abandonedOrdersCount,
    ).toBe(3);
  });
  test("transient conflict retries the decision across deadline", async () => {
    const o = await create(h, one());
    h.clock.advance(599999);
    const clock = h.app.get((await import("../../src/shared/clock")).Clock);
    const original = clock.now.bind(clock);
    let calls = 0;
    jest.spyOn(clock, "now").mockImplementation(() => {
      if (calls++ === 0) {
        h.clock.advance(1);
        const error = new MongoServerError({
          message: "forced transient conflict",
          code: 112,
        });
        error.addErrorLabel("TransientTransactionError");
        throw error;
      }
      return original();
    });
    const result = await financial(h, o.reference);
    expect(result.body.code).toBe("ORDER_EXPIRED");
    expect(calls).toBeGreaterThan(1);
    expect(await h.db.collection("attempts").countDocuments()).toBe(0);
  });
});
