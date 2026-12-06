import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { money } from "../components/OrderBreakdown";
import { StatusPill } from "../components/StatusPill";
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
      <p className="eyebrow">Transactions</p>
      <h1>Order history</h1>
      <p>Your saved purchases, newest first.</p>
      {error && <p role="alert">{error}</p>}
      {orders?.length === 0 && (
        <div className="panel empty-state">
          <span className="empty-icon" aria-hidden="true">
            ≡
          </span>
          <h2>No orders yet.</h2>
          <p>Your orders and payment activity will appear here.</p>
          <Link className="button" to="/">
            Browse catalogue
          </Link>
        </div>
      )}
      <div className="history">
        {orders?.map((o) => (
          <article key={o.reference}>
            <div className="history-main">
              <p className="reference">
                <strong>{o.reference}</strong>
              </p>
              <p className="muted">
                {new Date(o.createdAt).toLocaleString("en-GB")}
                <br />
                <time dateTime={o.createdAt}>{o.createdAt}</time>
              </p>
              <div className="status-row">
                <StatusPill status={o.orderStatus} prefix="Order: " />
                <StatusPill status={o.paymentStatus} prefix="Payment: " />
              </div>
            </div>
            <div className="history-amount">
              <p className="price">
                {money(o.totalMinor, o.currency)} <small>{o.currency}</small>
              </p>
              <Link className="view-order" to={"/orders/" + o.reference}>
                View order {o.reference}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
