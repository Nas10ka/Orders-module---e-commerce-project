import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, Detail } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { OrderBreakdown, money } from "../components/OrderBreakdown";
import { RefundActions } from "../components/RefundActions";
import { PaymentActions } from "../components/PaymentActions";
export function OrderDetailPage() {
  const { reference = "" } = useParams(),
    epoch = useDraft((s) => s.epoch);
  const [order, setOrder] = useState<Detail | null>(null),
    [error, setError] = useState("");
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
  return (
    <>
      <h1>Order detail</h1>
      {error && <p role="alert">{error}</p>}
      {order && (
        <>
          <p className="reference">
            Reference: <strong>{order.reference}</strong>
          </p>
          <p>Created: {order.createdAt}</p>
          <p>Payment deadline: {order.expiresAt}</p>
          <p>Order status: {order.orderStatus}</p>
          <p>Payment status: {order.paymentStatus}</p>
          <OrderBreakdown checkout={order.checkout} />
          {order.lastPaymentAttempt && (
            <p>Payment attempt: {order.lastPaymentAttempt.outcome}</p>
          )}
          {order.payment && (
            <>
              <h2>Original payment</h2>
              <p>
                Paid {money(order.payment.amountMinor, order.payment.currency)}
              </p>
              <p className="reference">Payment ID: {order.payment.id}</p>
            </>
          )}
          {order.lastRefundAttempt && (
            <p>Refund attempt: {order.lastRefundAttempt.outcome}</p>
          )}
          {order.refund && (
            <>
              <h2>Full refund</h2>
              <p>
                Refunded{" "}
                {money(order.refund.amountMinor, order.refund.currency)}
              </p>
              <p className="reference">Refund ID: {order.refund.id}</p>
            </>
          )}
          {order.availableActions.includes("refund") && (
            <RefundActions order={order} onChange={load} />
          )}
          {order.availableActions.includes("pay") && (
            <PaymentActions order={order} onChange={load} />
          )}
        </>
      )}
      <Link to="/orders">Order history</Link>
    </>
  );
}
