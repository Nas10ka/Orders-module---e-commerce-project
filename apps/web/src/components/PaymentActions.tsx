import { useState } from "react";
import { api, ApiError, Detail } from "../api/client";
export function PaymentActions({
  order,
  onChange,
}: {
  order: Detail;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function pay(simulate: string) {
    setBusy(true);
    setError("");
    try {
      await api(
        `/orders/${order.reference}/payments`,
        { simulate },
        "payment:" + order.reference,
      );
      onChange();
    } catch (e) {
      const err = e as ApiError;
      if (err.code !== "STALE_OWNER")
        setError(err.message + (err.code ? "" : " Retry the same payment."));
      if (err.code === "ORDER_EXPIRED") onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel simulation" aria-label="Payment">
      <p className="eyebrow">Sandbox simulation</p>
      <h2>Simulate payment</h2>
      <p>
        Pay before the saved deadline. A decline keeps your reservation until
        then.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy} onClick={() => pay("success")}>
          Simulate successful payment
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => pay("decline")}
        >
          Simulate declined payment
        </button>
      </div>
    </section>
  );
}
