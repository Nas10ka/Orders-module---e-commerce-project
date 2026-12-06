import { Harness } from "../support/replica-set";
import { http, review, place, worked, alex } from "../support/orders";
describe("US1 V1 checkout contract", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await new Harness().start();
  });
  afterAll(async () => h?.close());
  test("anonymous catalogue and normalized known profile", async () => {
    const a = await http(h).get("/api/catalogue").expect(200);
    expect(a.body.customer).toBeNull();
    expect(a.body.products).toHaveLength(6);
    expect(a.body.products[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        shortDescription: expect.any(String),
        inStock: expect.any(Number),
      }),
    );
    const b = await http(h)
      .get("/api/catalogue")
      .set("X-Customer-Email", " ALEX@EXAMPLE.TEST ")
      .expect(200);
    expect(b.body.customer).toMatchObject({
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    });
  });
  test.each(["", "invalid", "unknown@example.test"])(
    "invalid owner %s makes no writes",
    async (email) => {
      const r = await review(h, worked, email);
      expect(r.status).toBe(email.includes("@") ? 404 : 400);
      expect(await h.db.collection("orders").countDocuments()).toBe(0);
    },
  );
  test.each([
    {},
    { items: [] },
    { items: [{ productId: "chair", quantity: 0 }] },
    { items: [{ productId: "chair", quantity: -1 }] },
    { items: [{ productId: "chair", quantity: 1.5 }] },
    { items: [{ productId: "chair", quantity: 1 }], totalMinor: 1 },
    { ...worked, couponCodes: ["FURN10", "ALL10"] },
  ])("rejects invalid basket %#", async (body) => {
    const r = await review(h, body);
    expect(r.status).toBe(400);
    expect(r.body.issues.length).toBeGreaterThan(0);
  });
  test("unknown product, unavailable price and unsupported profile", async () => {
    expect(
      (await review(h, { items: [{ productId: "missing", quantity: 1 }] })).body
        .code,
    ).toBe("UNKNOWN_PRODUCT");
    expect(
      (
        await review(
          h,
          { items: [{ productId: "gbp-only", quantity: 1 }] },
          "cara@example.test",
        )
      ).body.code,
    ).toBe("PRICE_UNAVAILABLE");
    for (const change of [
      { deliveryCountry: "US" },
      { deliveryCountry: "GB", orderCurrency: "USD" },
    ]) {
      await h.db
        .collection("customers")
        .updateOne({ emailKey: alex }, { $set: change });
      expect((await review(h)).body.code).toBe("UNSUPPORTED_PROFILE");
    }
    await h.db
      .collection("customers")
      .updateOne(
        { emailKey: alex },
        { $set: { deliveryCountry: "GB", orderCurrency: "GBP" } },
      );
  });
  test("review is read-only; schema and keys enforced", async () => {
    const before = await h.db.collection("products").find().toArray();
    const r = await review(h);
    expect(r.status).toBe(200);
    expect(await h.db.collection("products").find().toArray()).toEqual(before);
    expect(await h.db.collection("orders").countDocuments()).toBe(0);
    await http(h)
      .post("/api/orders")
      .set("X-Customer-Email", alex)
      .send({ ...worked, reviewToken: r.body.reviewToken })
      .expect(400);
    expect(
      (
        await place(h, {
          ...worked,
          reviewToken: r.body.reviewToken,
          totalMinor: 1,
        })
      ).status,
    ).toBe(400);
  });
});
