import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError, Review } from "../api/client";
import { basket, useDraft } from "../state/checkout-draft";
import { OrderBreakdown } from "../components/OrderBreakdown";
import { Product } from "./CataloguePage";
export function CheckoutPage() {
  const { epoch, quantities, setQuantity, coupon, setCoupon } = useDraft(),
    navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]),
    [review, setReview] = useState<Review | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setReview(null);
    setError("");
    api<{ products: Product[] }>("/catalogue")
      .then((r) => setProducts(r.products))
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
  return (
    <>
      <h1>Checkout</h1>
      <p>
        Available stock is reserved for ten minutes when you place your order.
      </p>
      <Link to="/">Continue shopping</Link>
      <section aria-label="Edit basket">
        <h2>Your basket</h2>
        {Object.entries(quantities)
          .filter(([, q]) => q > 0)
          .map(([id, q]) => (
            <label key={id}>
              Quantity for {products.find((p) => p.id === id)?.name || id}
              <input
                aria-label={
                  "Quantity for " +
                  (products.find((p) => p.id === id)?.name || id)
                }
                type="number"
                min="0"
                value={q}
                onChange={(e) => setQuantity(id, Number(e.target.value))}
              />
            </label>
          ))}
        <label>
          Coupon code
          <input value={coupon} onChange={(e) => setCoupon(e.target.value)} />
        </label>
        <button disabled={busy} onClick={() => run()}>
          Review order
        </button>
      </section>
      {error && <p role="alert">{error}</p>}
      {review && (
        <>
          <OrderBreakdown checkout={review.checkout} />
          <button disabled={busy} onClick={() => run(true)}>
            Place order
          </button>
        </>
      )}
    </>
  );
}
