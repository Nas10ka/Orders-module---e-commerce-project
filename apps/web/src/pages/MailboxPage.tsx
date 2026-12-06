import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, MailboxReceipt } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { OrderBreakdown } from "../components/OrderBreakdown";
import { StatusPill } from "../components/StatusPill";
export function MailboxPage() {
  const epoch = useDraft((s) => s.epoch);
  const [receipts, setReceipts] = useState<MailboxReceipt[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback(() => {
    const current = useDraft.getState().epoch;
    setLoading(true);
    setError("");
    api<{ receipts: MailboxReceipt[] }>("/mailbox")
      .then((r) => {
        if (current === useDraft.getState().epoch) setReceipts(r.receipts);
      })
      .catch((e) => {
        if (current === useDraft.getState().epoch && e.code !== "STALE_OWNER") {
          setReceipts(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (current === useDraft.getState().epoch) setLoading(false);
      });
  }, [epoch]);
  useEffect(() => {
    setReceipts(null);
    load();
  }, [load]);
  return (
    <>
      <div className="heading">
        <div>
          <p className="eyebrow">SIMULATED INBOX</p>
          <h1>Simulated mailbox</h1>
          <p>
            Delivered order confirmation emails for the selected customer,
            newest first.
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={loading}
          onClick={load}
        >
          Refresh mailbox
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {receipts?.length === 0 && (
        <section className="panel empty-state">
          <div className="empty-icon" aria-hidden="true">
            ✉
          </div>
          <h2>No confirmation emails yet.</h2>
          <p>
            Pay an order before its deadline to receive a simulated confirmation
            email here.
          </p>
          <Link className="button" to="/orders">
            Order history
          </Link>
        </section>
      )}
      <div className="mailbox-list">
        {receipts?.map((r) => (
          <article className="panel mailbox-card" key={r.orderReference}>
            <div className="ledger-title">
              <h2>{r.subject}</h2>
              <StatusPill status="delivered" />
            </div>
            <div className="mailbox-meta">
              <p>
                <strong>To:</strong> {r.recipient}
              </p>
              <p className="reference">Payment ID: {r.paymentId}</p>
              <p className="muted">
                Delivered:{" "}
                <time dateTime={r.deliveredAt}>{r.deliveredAt}</time>
              </p>
              <Link to={"/orders/" + r.orderReference}>
                Open order {r.orderReference}
              </Link>
            </div>
            <OrderBreakdown checkout={r.checkout} />
          </article>
        ))}
      </div>
    </>
  );
}
