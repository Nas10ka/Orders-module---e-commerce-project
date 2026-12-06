import { Harness } from "../support/replica-set";
import { review, place, create, one, worked } from "../support/orders";
describe("US1 V5 review changes and creation replay", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test.each(["price", "coupon", "allocation"])(
    "changed %s requires explicit review",
    async (kind) => {
      const basket = kind === "allocation" ? one("shelf", 3) : worked;
      const r = await review(h, basket);
      if (kind === "price")
        await h.db
          .collection("products")
          .updateOne(
            { _id: "chair" as never },
            { $set: { "priceList.gbpMinor": 2000 } },
          );
      if (kind === "coupon")
        await h.db
          .collection("customers")
          .updateOne(
            { _id: "alex" as never },
            {
              $set: {
                "discountCoupons.0.discountPercentage": (
                  await import("mongodb")
                ).Decimal128.fromString("11"),
              },
            },
          );
      if (kind === "allocation")
        await h.db
          .collection("products")
          .updateOne({ _id: "shelf" as never }, { $set: { inStock: 0 } });
      const result = await place(h, {
        ...basket,
        reviewToken: r.body.reviewToken,
      });
      expect(result.status).toBe(409);
      expect(result.body.code).toBe("REVIEW_CHANGED");
      expect(result.body.review.reviewToken).not.toBe(r.body.reviewToken);
      expect(await h.db.collection("orders").countDocuments()).toBe(0);
    },
  );
  test("lost create response, same-key race, changed intent, late replay", async () => {
    const r = await review(h, one());
    const body = { ...one(), reviewToken: r.body.reviewToken };
    const [a, b] = await Promise.all([
      place(h, body, "same"),
      place(h, body, "same"),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body).toEqual(b.body);
    expect(a.body.reference).toMatch(/^\d{8}$/);
    expect(await h.db.collection("orders").countDocuments()).toBe(1);
    expect(
      (await place(h, { ...body, couponCode: "ALL10" }, "same")).body.code,
    ).toBe("IDEMPOTENCY_MISMATCH");
    h.clock.advance(700000);
    const replay = await place(h, body, "same");
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(a.body);
  });
});
