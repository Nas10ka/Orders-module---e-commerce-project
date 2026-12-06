import { Checkout } from "../api/client";
export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    amount / 100,
  );
export function OrderBreakdown({ checkout: c }: { checkout: Checkout }) {
  const currency = c.customer.orderCurrency;
  return (
    <section className="breakdown" aria-label="Order breakdown">
      <h2>Price breakdown</h2>
      <p className="region-badge">
        {c.customer.deliveryCountry} · {currency} · VAT rate {c.vatRatePercent}%
      </p>
      {c.coupon && (
        <p className="coupon-badge">
          Coupon {c.coupon.code} · {c.coupon.discountPercentage}%
        </p>
      )}
      <div className="lines">
        {c.lines.map((l) => (
          <article key={l.productId}>
            <h3>{l.name}</h3>
            <p>{l.shortDescription}</p>
            <dl>
              <div>
                <dt>Quantity</dt>
                <dd>{l.quantity}</dd>
              </div>
              <div>
                <dt>Reserved / backordered</dt>
                <dd>
                  {l.reservedQuantity} / {l.backorderedQuantity}
                </dd>
              </div>
              <div>
                <dt>Unit price</dt>
                <dd>{money(l.unitPriceMinor, currency)}</dd>
              </div>
              <div>
                <dt>Subtotal</dt>
                <dd>{money(l.subtotalMinor, currency)}</dd>
              </div>
              <div>
                <dt>Discount</dt>
                <dd>{money(l.discountMinor, currency)}</dd>
              </div>
              <div>
                <dt>VAT ({c.vatRatePercent}%)</dt>
                <dd>{money(l.vatMinor, currency)}</dd>
              </div>
              <div>
                <dt>Line total</dt>
                <dd>{money(l.totalMinor, currency)}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
      <dl className="totals">
        <div>
          <dt>Subtotal</dt>
          <dd>{money(c.subtotalMinor, currency)}</dd>
        </div>
        <div>
          <dt>Discount</dt>
          <dd>{money(c.discountMinor, currency)}</dd>
        </div>
        <div>
          <dt>VAT ({c.vatRatePercent}%)</dt>
          <dd>{money(c.vatMinor, currency)}</dd>
        </div>
        <div className="total">
          <dt>Total payable</dt>
          <dd>
            {money(c.totalMinor, currency)} {currency}
          </dd>
        </div>
      </dl>
    </section>
  );
}
