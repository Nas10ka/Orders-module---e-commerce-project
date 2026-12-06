import { Harness } from "../support/replica-set";
import { review, place, create, one, worked } from "../support/orders";
describe("US1 V3 coupon eligibility and reuse", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test.each([
    ["OLD10", "chair", "alex"],
    ["UNKNOWN", "chair", "alex"],
    ["ALEX5", "radio", "bea"],
    ["FURN10", "radio", "alex"],
  ])("rejects %s on %s for %s", async (code, id, owner) => {
    const r = await review(
      h,
      { ...one(id), couponCode: code },
      owner + "@example.test",
    );
    expect(r.status).toBe(422);
    expect(r.body.code).toBe("INVALID_COUPON");
  });
  test.each(["awaiting_payment", "confirmed", "expired", "refunded"])(
    "reuse after %s",
    async (orderStatus) => {
      const a = await create(h);
      await h.db
        .collection("orders")
        .updateOne({ _id: a.reference }, { $set: { orderStatus } });
      const b = await create(h);
      expect(b.checkout.discountMinor).toBe(400);
    },
  );
  test("mixed and unrestricted, zero total, coupon expiry at placement", async () => {
    expect(
      (
        await review(h, {
          items: [
            { productId: "chair", quantity: 1 },
            { productId: "token", quantity: 1 },
          ],
          couponCode: "FURN10",
        })
      ).body.checkout.discountMinor,
    ).toBe(200);
    expect(
      (await review(h, { ...one("token"), couponCode: "ALL10" })).body.checkout
        .discountMinor,
    ).toBe(1);
    expect(
      (await review(h, { ...one("chair"), couponCode: "FREE100" })).body
        .checkout.totalMinor,
    ).toBe(0);
    const r = await review(h, worked);
    await h.db
      .collection("customers")
      .updateOne(
        { _id: "alex" as never },
        { $set: { "discountCoupons.0.expired": true } },
      );
    expect(
      (await place(h, { ...worked, reviewToken: r.body.reviewToken })).body
        .code,
    ).toBe("INVALID_COUPON");
    expect(await h.db.collection("orders").countDocuments()).toBe(0);
  });
});
