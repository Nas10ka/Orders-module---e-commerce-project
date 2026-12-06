import { priceCheckout } from "../../src/checkout/pricing";
import { Decimal128 } from "mongodb";
import { CustomerRecord } from "../../src/customers/customer.record";
import { ProductRecord } from "../../src/catalogue/product.record";
const customers = require("../../../../fixtures/customers.json");
const products: ProductRecord[] = require("../../../../fixtures/products.json");
const customer = (id = "alex"): CustomerRecord => ({
  ...customers.find((c: CustomerRecord) => c._id === id),
  discountCoupons: customers
    .find((c: CustomerRecord) => c._id === id)
    .discountCoupons.map((c: Record<string, string>) => ({
      ...c,
      discountPercentage: Decimal128.fromString(c.discountPercentage),
    })),
});
describe("US1 V2 exact line pricing", () => {
  test.each([
    ["alex", 920, 5518, 720],
    ["bea", 1058, 5656, 828],
    ["cara", 1058, 5656, 828],
  ])("%s worked basket", (id, vat, total, lineVat) => {
    const c = customer(id as string);
    const out = priceCheckout(c, products, {
      items: [
        { productId: "chair", quantity: 2 },
        { productId: "radio", quantity: 1 },
      ],
      couponCode: "FURN10",
    });
    expect(out).toMatchObject({
      subtotalMinor: 4998,
      discountMinor: 400,
      vatMinor: vat,
      totalMinor: total,
    });
    expect(out.lines.map((l) => l.vatMinor)).toEqual([
      lineVat,
      id === "alex" ? 200 : 230,
    ]);
  });
  test("half-up and duplicate aggregation", () => {
    for (const [items, discount, vat, total] of [
      [[{ productId: "token", quantity: 1 }], 1, 1, 5],
      [
        [
          { productId: "token", quantity: 1 },
          { productId: "token", quantity: 1 },
        ],
        1,
        2,
        11,
      ],
    ] as const) {
      const out = priceCheckout(customer(), products, {
        items: [...items],
        couponCode: "ALL10",
      });
      expect(out.lines).toHaveLength(1);
      expect(out).toMatchObject({
        discountMinor: discount,
        vatMinor: vat,
        totalMinor: total,
      });
    }
  });
  test("fractional exact percentage and overflow", () => {
    const c = customer();
    c.discountCoupons[0].discountPercentage = Decimal128.fromString("12.5");
    expect(
      priceCheckout(c, products, {
        items: [{ productId: "chair", quantity: 1 }],
        couponCode: "FURN10",
      }).discountMinor,
    ).toBe(250);
    expect(() =>
      priceCheckout(c, [{ ...products[0], inStock: Number.MAX_SAFE_INTEGER }], {
        items: [{ productId: "chair", quantity: Number.MAX_SAFE_INTEGER }],
      }),
    ).toThrow();
  });
  test("listed zero price is valid; missing price remains unavailable", () => {
    const c = customer(),
      zero = { ...products[0], priceList: { gbpMinor: 0 } };
    expect(
      priceCheckout(c, [zero], {
        items: [{ productId: zero._id, quantity: 1 }],
      }).totalMinor,
    ).toBe(0);
    const tiny = customer();
    tiny.discountCoupons[0].discountPercentage =
      Decimal128.fromString("1E-101");
    expect(
      priceCheckout(tiny, products, {
        items: [{ productId: "chair", quantity: 1 }],
        couponCode: "FURN10",
      }).discountMinor,
    ).toBe(0);
    expect(() =>
      priceCheckout(c, [{ ...zero, priceList: {} }], {
        items: [{ productId: zero._id, quantity: 1 }],
      }),
    ).toThrow();
  });
});
