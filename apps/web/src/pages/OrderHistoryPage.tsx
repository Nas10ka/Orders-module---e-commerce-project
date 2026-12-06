import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { money } from "../components/OrderBreakdown";
interface Summary {
  reference: string;
  createdAt: string;
  currency: string;
  totalMinor: number;
  orderStatus: string;
  paymentStatus: string;
}
export function OrderHistoryPage() {
  const epoch = useDraft((s) => s.epoch),
    [orders, setOrders] = useState<Summary[] | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setOrders(null);
    setError("");
    api<{ orders: Summary[] }>("/orders")
      .then((r) => {
        if (live) setOrders(r.orders);
      })
      .catch((e) => {
        if (live && e.code !== "STALE_OWNER") setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [epoch]);
  return (
    <>
      <h1>Order history</h1>
      <p>Your saved purchases, newest first.</p>
      {error && <p role="alert">{error}</p>}
      {orders?.length === 0 && (
        <>
          <p>No orders yet.</p>
          <Link className="button" to="/">
            Browse catalogue
          </Link>
        </>
      )}
      <div className="history">
        {orders?.map((o) => (
          <article key={o.reference}>
            <p className="reference">
              <strong>{o.reference}</strong>
            </p>
            <p>{o.createdAt}</p>
            <p>
              {money(o.totalMinor, o.currency)} {o.currency}
            </p>
            <p>
              Order: {o.orderStatus} · Payment: {o.paymentStatus}
            </p>
            <Link to={"/orders/" + o.reference}>View order {o.reference}</Link>
          </article>
        ))}
      </div>
    </>
  );
}
