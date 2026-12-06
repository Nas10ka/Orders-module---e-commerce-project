import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, Detail } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { OrderBreakdown, money } from "../components/OrderBreakdown";
import { RefundActions } from "../components/RefundActions";
import { PaymentActions } from "../components/PaymentActions";
import { StatusPill } from "../components/StatusPill";
export function OrderDetailPage() {
  const { reference = "" } = useParams(),
    epoch = useDraft((s) => s.epoch);
  const [order, setOrder] = useState<Detail | null>(null),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const load = useCallback(() => {
    const current = useDraft.getState().epoch;
    api<Detail>("/orders/" + reference)
      .then((r) => {
        if (current === useDraft.getState().epoch) setOrder(r);
      })
      .catch((e) => {
        if (e.code !== "STALE_OWNER") setError(e.message);
      });
  }, [reference, epoch]);
  useEffect(() => {
    setOrder(null);
    setError("");
    load();
  }, [load]);
  useEffect(() => {
    if (!order || !order.availableActions.includes("pay")) return;
    const timer = setTimeout(
      load,
      Math.min(
        2147483647,
        Math.max(100, new Date(order.expiresAt).getTime() - Date.now() + 50),
      ),
    );
    return () => clearTimeout(timer);
  }, [order, load]);
  useEffect(() => {
    if (order?.orderStatus !== "awaiting_payment") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [order?.orderStatus]);
  const seconds = order
    ? Math.max(0, Math.ceil((Date.parse(order.expiresAt) - now) / 1000))
    : 0;
  return (
    <>
      <Link className="back-link" to="/orders">
        ← Order history
      </Link>
      <h1>Order detail</h1>
      {error && <p role="alert">{error}</p>}
      {order && (
        <>
          <div className="detail-heading">
            <div>
              <p className="reference">
                Reference: <strong>{order.reference}</strong>
              </p>
              <p className="muted">
                Created:{" "}
                <time dateTime={order.createdAt}>{order.createdAt}</time>
              </p>
            </div>
            <div className="status-row">
              <StatusPill status={order.orderStatus} prefix="Order status: " />
              <StatusPill
                status={order.paymentStatus}
                prefix="Payment status: "
              />
            </div>
          </div>
          <div
            className={
              "deadline " +
              (order.orderStatus === "awaiting_payment" && seconds < 120
                ? "urgent"
                : "")
            }
          >
            {order.orderStatus === "awaiting_payment" && (
              <strong role="timer" aria-label="Time remaining">
                {Math.floor(seconds / 60)}:
                {String(seconds % 60).padStart(2, "0")} remaining to pay
              </strong>
            )}
            <span>
              Payment deadline:{" "}
              <time dateTime={order.expiresAt}>{order.expiresAt}</time>
            </span>
          </div>
          <div className="detail-layout">
            <div>
              <div className="panel">
                <OrderBreakdown checkout={order.checkout} />
              </div>
              <section
                className="activity"
                aria-label="Financial activity ledger"
              >
                <p className="eyebrow">Transaction timeline</p>
                <h2>Financial activity</h2>
                {!order.payment && !order.lastPaymentAttempt && (
                  <div className="panel muted">
                    No financial activity recorded.
                  </div>
                )}
                {order.payment && (
                  <article className="panel ledger-card">
                    <div className="ledger-title">
                      <h3>Original payment</h3>
                      <StatusPill status="succeeded" />
                    </div>
                    <p className="ledger-amount">
                      Paid{" "}
                      {money(order.payment.amountMinor, order.payment.currency)}
                    </p>
                    <p className="reference">Payment ID: {order.payment.id}</p>
                    <time dateTime={order.payment.recordedAt}>
                      {order.payment.recordedAt}
                    </time>
                  </article>
                )}
                {order.lastPaymentAttempt && (
                  <article className="panel ledger-card">
                    <StatusPill
                      status={order.lastPaymentAttempt.outcome}
                      prefix="Payment attempt: "
                    />
                    <p className="reference">
                      Attempt ID: {order.lastPaymentAttempt.id}
                    </p>
                    <time dateTime={order.lastPaymentAttempt.recordedAt}>
                      {order.lastPaymentAttempt.recordedAt}
                    </time>
                  </article>
                )}
                {order.refund && (
                  <article className="panel ledger-card">
                    <div className="ledger-title">
                      <h3>Full refund</h3>
                      <StatusPill status="refunded" />
                    </div>
                    <p className="ledger-amount">
                      Refunded{" "}
                      {money(order.refund.amountMinor, order.refund.currency)}
                    </p>
                    <p className="reference">Refund ID: {order.refund.id}</p>
                    <time dateTime={order.refund.recordedAt}>
                      {order.refund.recordedAt}
                    </time>
                  </article>
                )}
                {order.lastRefundAttempt && (
                  <article className="panel ledger-card">
                    <StatusPill
                      status={order.lastRefundAttempt.outcome}
                      prefix="Refund attempt: "
                    />
                    <p className="reference">
                      Attempt ID: {order.lastRefundAttempt.id}
                    </p>
                    <time dateTime={order.lastRefundAttempt.recordedAt}>
                      {order.lastRefundAttempt.recordedAt}
                    </time>
                  </article>
                )}
              </section>
            </div>
            <aside className="simulation-column">
              {order.availableActions.includes("refund") && (
                <RefundActions order={order} onChange={load} />
              )}
              {order.availableActions.includes("pay") && (
                <PaymentActions order={order} onChange={load} />
              )}
              {!order.availableActions.length && (
                <section className="panel terminal-state">
                  <p className="eyebrow">Order complete</p>
                  <h2>
                    {order.paymentStatus === "refunded"
                      ? "Refund complete"
                      : order.orderStatus === "expired"
                        ? "Reservation expired"
                        : "No action needed"}
                  </h2>
                  <p>
                    {order.paymentStatus === "refunded"
                      ? "The full amount was returned to the original payment. Your transaction records remain available here."
                      : order.orderStatus === "expired"
                        ? "The payment window has closed. Browse the catalogue to start a new order."
                        : "All available actions are complete. Review your transaction records here."}
                  </p>
                  <Link className="button secondary" to="/">
                    Browse catalogue
                  </Link>
                </section>
              )}
              <p className="panel-note">
                Sandbox environment. Payments and refunds are simulated.
              </p>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
