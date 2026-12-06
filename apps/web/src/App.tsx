import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { api } from "./api/client";
import { useDraft } from "./state/checkout-draft";
import { CataloguePage } from "./pages/CataloguePage";
import { OrderHistoryPage } from "./pages/OrderHistoryPage";
import { OrderDetailPage } from "./pages/OrderDetailPage";
import { CheckoutPage } from "./pages/CheckoutPage";
function Shell() {
  const { email, selectEmail, epoch } = useDraft(),
    [input, setInput] = useState(email),
    [profile, setProfile] = useState(""),
    [error, setError] = useState("");
  const navigate = useNavigate();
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
          Orders<span> / local studio</span>
        </Link>
        <nav>
          <Link to="/">Catalogue</Link>
          <Link to="/checkout">Checkout</Link>
          <Link to="/orders">Order history</Link>
        </nav>
      </header>
      <main>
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
            {profile || "Browse freely. Select a sample customer to order."}
          </p>
        </form>
        {error && <p role="alert">{error}</p>}
        <div key={epoch}>
          <Routes>
            <Route path="/" element={<CataloguePage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders" element={<OrderHistoryPage />} />
            <Route path="/orders/:reference" element={<OrderDetailPage />} />
            <Route path="*" element={<h1>Page not found</h1>} />
          </Routes>
        </div>
      </main>
      <footer>Local assessment · Simulated payments and refunds</footer>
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
