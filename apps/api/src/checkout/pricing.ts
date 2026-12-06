import { Basket, Checkout, Placement } from "./checkout.record";
import { CustomerRecord } from "../customers/customer.record";
import { ProductRecord } from "../catalogue/product.record";
import { invalid, Problem } from "../http/problem.filter";
export function normalizeBasket(
  input: unknown,
  placement = false,
): Basket | Placement {
  if (!input || typeof input !== "object" || Array.isArray(input))
    invalid("Provide an order basket.");
  const body = input as Record<string, unknown>,
    allowed = ["items", "couponCode", ...(placement ? ["reviewToken"] : [])];
  if (Object.keys(body).some((k) => !allowed.includes(k)))
    invalid("Unexpected fields. Submit items and one optional coupon only.");
  if (!Array.isArray(body.items) || body.items.length === 0)
    invalid("Choose at least one item.", "items");
  const grouped = new Map<string, number>();
  for (const item of body.items) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).some((k) => !["productId", "quantity"].includes(k))
    )
      invalid("Invalid item.", "items");
    const { productId, quantity } = item;
    if (
      typeof productId !== "string" ||
      !productId.trim() ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    )
      invalid("Use a product ID and positive whole quantity.", "items");
    const sum = (grouped.get(productId) || 0) + quantity;
    if (!Number.isSafeInteger(sum))
      throw new Problem(
        422,
        "AMOUNT_OUT_OF_RANGE",
        "Quantity exceeds the safe range.",
      );
    grouped.set(productId, sum);
  }
  if (
    body.couponCode !== undefined &&
    (typeof body.couponCode !== "string" || !body.couponCode.trim())
  )
    invalid("Provide one nonempty coupon code.", "couponCode");
  if (placement && (typeof body.reviewToken !== "string" || !body.reviewToken))
    invalid("Review the order before placement.", "reviewToken");
  return {
    items: [...grouped]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([productId, quantity]) => ({ productId, quantity })),
    ...(body.couponCode !== undefined
      ? { couponCode: (body.couponCode as string).trim() }
      : {}),
    ...(placement ? { reviewToken: body.reviewToken as string } : {}),
  };
}
function safe(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Problem(
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Amount exceeds the safe integer range.",
    );
  return Number(value);
}
const round = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);
function percentage(value: string): [bigint, bigint] {
  // Decimal128 can serialize fractional percentages using exponent notation.
  const match = /^(\d+)(?:\.(\d*))?(?:E([+-]?\d+))?$/i.exec(value);
  if (!match)
    throw new Problem(422, "INVALID_COUPON", "Invalid coupon percentage.");
  const decimals = match[2] || "",
    exponent = Number(match[3] || 0) - decimals.length;
  if (Math.abs(exponent) > 6176)
    throw new Problem(422, "INVALID_COUPON", "Invalid coupon precision.");
  const n =
      BigInt(match[1] + decimals) *
      (exponent > 0 ? 10n ** BigInt(exponent) : 1n),
    d = exponent < 0 ? 10n ** BigInt(-exponent) : 1n;
  if (n > 100n * d)
    throw new Problem(422, "INVALID_COUPON", "Coupon percentage exceeds 100.");
  return [n, d];
}
export function priceCheckout(
  customer: CustomerRecord,
  products: ProductRecord[],
  input: unknown,
): Checkout {
  const basket = normalizeBasket(input);
  if (
    !["GB", "IE"].includes(customer.deliveryCountry) ||
    !["GBP", "EUR"].includes(customer.orderCurrency)
  )
    throw new Problem(
      422,
      "UNSUPPORTED_PROFILE",
      "Only GB/IE delivery and GBP/EUR orders are supported.",
    );
  const selected = basket.items.map((item) => {
    const p = products.find((p) => p._id === item.productId);
    if (!p)
      throw new Problem(422, "UNKNOWN_PRODUCT", "Unknown product.", {
        issues: [
          {
            field: "items",
            productId: item.productId,
            message: "Product not found.",
          },
        ],
      });
    return { p, ...item };
  });
  const coupon = basket.couponCode
    ? customer.discountCoupons.find(
        (c) => c.code === basket.couponCode && !c.expired,
      )
    : undefined;
  if (
    basket.couponCode &&
    (!coupon ||
      !selected.some(
        ({ p }) => coupon.category === null || coupon.category === p.category,
      ))
  )
    throw new Problem(
      422,
      "INVALID_COUPON",
      "Coupon must be active, assigned to this customer and match an item.",
      {
        issues: [
          { field: "couponCode", message: "Correct or remove this coupon." },
        ],
      },
    );
  const vat = customer.deliveryCountry === "GB" ? 20 : 23;
  const lines = selected.map(({ p, productId, quantity }) => {
    const unitPriceMinor =
      customer.orderCurrency === "GBP"
        ? p.priceList.gbpMinor
        : p.priceList.eurMinor;
    if (unitPriceMinor === undefined)
      throw new Problem(
        422,
        "PRICE_UNAVAILABLE",
        "Item has no listed price in this currency.",
        {
          issues: [
            { field: "items", productId, message: "No listed currency price." },
          ],
        },
      );
    if (
      !Number.isSafeInteger(unitPriceMinor) ||
      unitPriceMinor < 0 ||
      !Number.isSafeInteger(p.inStock) ||
      p.inStock < 0
    )
      throw new Problem(
        422,
        "AMOUNT_OUT_OF_RANGE",
        "Invalid stored amount or stock.",
      );
    const reservedQuantity = Math.min(quantity, p.inStock),
      backorderedQuantity = quantity - reservedQuantity;
    if (backorderedQuantity && !p.allowSellingWhenOutOfStock)
      throw new Problem(
        409,
        "INSUFFICIENT_STOCK",
        "Not enough available units.",
        {
          issues: [
            {
              field: "items",
              productId,
              availableQuantity: p.inStock,
              message: "Reduce quantity or choose another item.",
            },
          ],
        },
      );
    const subtotal = BigInt(quantity) * BigInt(unitPriceMinor);
    safe(subtotal);
    const [n, d] =
      coupon && (coupon.category === null || coupon.category === p.category)
        ? percentage(coupon.discountPercentage.toString())
        : [0n, 1n];
    const discount = round(subtotal * n, 100n * d),
      tax = round((subtotal - discount) * BigInt(vat), 100n);
    return {
      productId,
      name: p.name,
      shortDescription: p.shortDescription,
      category: p.category,
      quantity,
      reservedQuantity,
      backorderedQuantity,
      unitPriceMinor,
      subtotalMinor: safe(subtotal),
      discountMinor: safe(discount),
      vatMinor: safe(tax),
      totalMinor: safe(subtotal - discount + tax),
    };
  });
  const sum = (
    key: "subtotalMinor" | "discountMinor" | "vatMinor" | "totalMinor",
  ) => safe(lines.reduce((n, l) => n + BigInt(l[key]), 0n));
  return {
    customer: {
      email: customer.email,
      deliveryCountry: customer.deliveryCountry as "GB" | "IE",
      orderCurrency: customer.orderCurrency as "GBP" | "EUR",
    },
    coupon: coupon
      ? {
          code: coupon.code,
          discountPercentage: coupon.discountPercentage.toString(),
          category: coupon.category,
        }
      : null,
    vatRatePercent: vat,
    lines,
    subtotalMinor: sum("subtotalMinor"),
    discountMinor: sum("discountMinor"),
    vatMinor: sum("vatMinor"),
    totalMinor: sum("totalMinor"),
  };
}
