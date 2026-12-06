import { useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api/client";
import { useDraft } from "./state/checkout-draft";
import { CataloguePage } from "./pages/CataloguePage";
import { OrderHistoryPage } from "./pages/OrderHistoryPage";
import { OrderDetailPage } from "./pages/OrderDetailPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { MailboxPage } from "./pages/MailboxPage";
function Shell() {
  const { email, selectEmail, epoch } = useDraft(),
    [input, setInput] = useState(email),
    [profile, setProfile] = useState(""),
    [error, setError] = useState("");
  const quantities = useDraft((s) => s.quantities);
  const count = Object.values(quantities).reduce(
    (sum, q) => sum + Math.max(0, q),
    0,
  );
  useEffect(() => {
    setProfile("");
    setError("");
    if (!email) return;
    let live = true;
    api<{ customer: { deliveryCountry: string; orderCurrency: string } }>(
      "/catalogue",
    )
      .then((r) => {
        if (live) {
          useDraft.getState().rememberKnown(email);
          setProfile(
            r.customer.deliveryCountry + " · " + r.customer.orderCurrency,
          );
        }
      })
      .catch((e) => {
        if (live && e.code !== "STALE_OWNER") setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [email, epoch]);
  return (
    <>
      <header>
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            O
          </span>{" "}
          Orders <span className="test-badge">Test mode</span>
        </Link>
        <nav aria-label="Main navigation">
          <NavLink to="/" end>
            Catalogue
          </NavLink>
          <span className="cart-link">
            <NavLink to="/checkout">Checkout</NavLink>
            <span
              className="cart-count"
              aria-label={`${count} items in basket`}
            >
              {count}
            </span>
          </span>
          <NavLink to="/orders">Order history</NavLink>
          <NavLink to="/mailbox">Mailbox</NavLink>
        </nav>
      </header>
      <main>
        <section className="identity-bar" aria-label="Sandbox identity">
          <div className="identity-heading">
            <span className="eyebrow">Sandbox identity</span>
            <span className="muted">Explore with a sample customer</span>
          </div>
          <form
            className="customer"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              selectEmail(input);
            }}
          >
            <label>
              Sample customer email
              <input
                type="text"
                value={input}
                placeholder="alex@example.test"
                onChange={(e) => setInput(e.target.value)}
              />
            </label>
            <button type="submit">Select customer</button>
            <p>
              {profile ? (
                <span className="status status-expired">{profile}</span>
              ) : (
                "Browse freely. Select a sample customer to order."
              )}
            </p>
          </form>
          <div className="quick-customers">
            {["alex", "bea", "cara", "empty"].map((name) => {
              const sample = name + "@example.test";
              return (
                <button
                  type="button"
                  className="chip"
                  key={name}
                  aria-pressed={email === sample}
                  onClick={() => {
                    setInput(sample);
                    selectEmail(sample);
                  }}
                >
                  {sample}
                </button>
              );
            })}
          </div>
        </section>
        {error && <p role="alert">{error}</p>}
        <div key={epoch}>
          <Routes>
            <Route path="/" element={<CataloguePage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders" element={<OrderHistoryPage />} />
            <Route path="/orders/:reference" element={<OrderDetailPage />} />
            <Route path="/mailbox" element={<MailboxPage />} />
            <Route path="*" element={<h1>Page not found</h1>} />
          </Routes>
        </div>
      </main>
      <footer>
        Sandbox environment · Simulated payments and refunds · No real money
        moves
      </footer>
    </>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
