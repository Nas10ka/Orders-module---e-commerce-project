import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError, Review } from "../api/client";
import { basket, useDraft } from "../state/checkout-draft";
import { OrderBreakdown } from "../components/OrderBreakdown";
import { QuantityControl } from "../components/QuantityControl";
import { money } from "../components/OrderBreakdown";
import { Product } from "./CataloguePage";
export function CheckoutPage() {
  const { epoch, quantities, setQuantity, coupon, setCoupon } = useDraft(),
    navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]),
    [currency, setCurrency] = useState("GBP"),
    [review, setReview] = useState<Review | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setReview(null);
    setError("");
    api<{ products: Product[]; customer: { orderCurrency: string } | null }>(
      "/catalogue",
    )
      .then((r) => {
        setProducts(r.products);
        setCurrency(r.customer?.orderCurrency || "GBP");
      })
      .catch(() => {});
  }, [epoch]);
  useEffect(() => {
    setReview(null);
  }, [quantities, coupon]);
  async function run(place = false) {
    setBusy(true);
    setError("");
    try {
      if (place && review) {
        const r = await api<{ reference: string }>(
          "/orders",
          { ...basket(), reviewToken: review.reviewToken },
          "placement",
        );
        navigate("/orders/" + r.reference);
      } else setReview(await api<Review>("/order-reviews", basket()));
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "STALE_OWNER") return;
      if (err.review) setReview(err.review);
      setError(err.message + (err.code ? "" : " Retry the same request."));
    } finally {
      setBusy(false);
    }
  }
  const basketEntries = Object.entries(quantities).filter(([, q]) => q > 0);
  const hasItems = basketEntries.length > 0;
  const priceFor = (product?: Product) =>
    currency === "EUR"
      ? product?.priceList.eurMinor
      : product?.priceList.gbpMinor;
  const hasUnavailableItem = basketEntries.some(([id, q]) => {
    const product = products.find((p) => p.id === id);
    if (!product) return false;
    return (
      priceFor(product) === undefined ||
      (!product.allowSellingWhenOutOfStock && q > product.inStock)
    );
  });
  return (
    <>
      <h1>Checkout</h1>
      <p>
        Available stock is reserved for ten minutes when you place your order.
      </p>
      <Link to="/">Continue shopping</Link>
      <div className="checkout-layout">
        <section className="panel" aria-label="Edit basket">
          <h2>Your basket</h2>
          {basketEntries.map(([id, q]) => {
            const product = products.find((p) => p.id === id);
            const name = product?.name || id;
            const price = priceFor(product);
            const missingPrice = product !== undefined && price === undefined;
            const overStock =
              product !== undefined &&
              !product.allowSellingWhenOutOfStock &&
              q > product.inStock;
            const backordered =
              product !== undefined &&
              product.allowSellingWhenOutOfStock &&
              q > product.inStock
                ? q - product.inStock
                : 0;
            return (
              <div className="basket-item" key={id}>
                <div>
                  <h3>{name}</h3>
                  <p className="muted">
                    {price === undefined
                      ? "Unavailable in " + currency
                      : money(price, currency) + " each · excl. VAT"}
                  </p>
                  {missingPrice && (
                    <span className="status status-declined">
                      Unavailable in {currency}
                    </span>
                  )}
                  {!missingPrice && overStock && (
                    <span className="status status-declined">
                      {product.inStock === 0
                        ? "Out of stock"
                        : `Only ${product.inStock} left`}
                    </span>
                  )}
                  {product && !missingPrice && backordered > 0 && (
                    <p className="backorder-note">
                      {product.inStock > 0
                        ? `${product.inStock} in stock · ${backordered} backordered`
                        : `${backordered} backordered`}
                    </p>
                  )}
                </div>
                <QuantityControl
                  name={name}
                  value={q}
                  max={
                    missingPrice
                      ? 0
                      : product && !product.allowSellingWhenOutOfStock
                        ? product.inStock
                        : undefined
                  }
                  onChange={(n) => setQuantity(id, n)}
                />
              </div>
            );
          })}
          {!hasItems && (
            <p className="muted">
              Your basket is empty. Add items from the catalogue to get started.
            </p>
          )}
          <label>
            Coupon code
            <input value={coupon} onChange={(e) => setCoupon(e.target.value)} />
          </label>
          <button
            disabled={busy || !hasItems || hasUnavailableItem}
            onClick={() => run()}
          >
            Review order
          </button>
        </section>
        <aside className="review-panel panel">
          <p className="eyebrow">Order summary</p>
          {error && <p role="alert">{error}</p>}
          {review ? (
            <>
              <OrderBreakdown checkout={review.checkout} />
              <button
                disabled={busy || !hasItems || hasUnavailableItem}
                onClick={() => run(true)}
              >
                Place order
              </button>
            </>
          ) : (
            <div className="summary-placeholder">
              <h2>Every penny, accounted for.</h2>
              <p>
                Review your basket to see discounts, VAT and your final total
                before placing an order.
              </p>
            </div>
          )}
          <p className="panel-note">
            Test mode · No real payment will be taken.
          </p>
        </aside>
      </div>
    </>
  );
}
