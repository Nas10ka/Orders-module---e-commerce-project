import { useState } from "react";
import { api, ApiError, Detail } from "../api/client";
import { money } from "./OrderBreakdown";
export function RefundActions({
  order,
  onChange,
}: {
  order: Detail;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function refund(simulate: string) {
    setBusy(true);
    setError("");
    try {
      await api(
        `/orders/${order.reference}/refunds`,
        { simulate },
        "refund:" + order.reference,
      );
      onChange();
    } catch (e) {
      const err = e as ApiError;
      if (err.code !== "STALE_OWNER")
        setError(err.message + (err.code ? "" : " Retry the same refund."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel simulation" aria-label="Full refund">
      <p className="eyebrow">Sandbox simulation</p>
      <h2>Request a full refund</h2>
      <p>
        Refund {money(order.payment!.amountMinor, order.payment!.currency)} to
        the original payment. Goods remain sold.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          className="warning"
          disabled={busy}
          onClick={() => refund("success")}
        >
          Refund full amount
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => refund("fail")}
        >
          Simulate failed refund
        </button>
      </div>
    </section>
  );
}
