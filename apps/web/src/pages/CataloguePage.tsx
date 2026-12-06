import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { money } from "../components/OrderBreakdown";
export interface Product {
  id: string;
  name: string;
  shortDescription: string;
  category: string | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceList: { gbpMinor?: number; eurMinor?: number };
}
export function CataloguePage() {
  const { email, epoch, quantities, setQuantity } = useDraft();
  const [products, setProducts] = useState<Product[]>([]),
    [error, setError] = useState(""),
    [currency, setCurrency] = useState("GBP");
  useEffect(() => {
    let live = true;
    setError("");
    setProducts([]);
    api<{ products: Product[]; customer: { orderCurrency: string } | null }>(
      "/catalogue",
    )
      .then((r) => {
        if (live) {
          setProducts(r.products);
          setCurrency(r.customer?.orderCurrency || "GBP");
        }
      })
      .catch((e) => {
        if (live && e.code !== "STALE_OWNER") setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [epoch, email]);
  return (
    <>
      <div className="heading">
        <div>
          <p className="eyebrow">SAMPLE COLLECTION</p>
          <h1>Find something good.</h1>
          <p>Choose your items. Review every penny before reserving.</p>
        </div>
        <Link className="button" to="/checkout">
          Checkout
        </Link>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="catalogue">
        {products.map((p) => {
          const price =
            currency === "EUR" ? p.priceList.eurMinor : p.priceList.gbpMinor;
          return (
            <article key={p.id}>
              <p className="eyebrow">{p.category || "Collection"}</p>
              <h2>{p.name}</h2>
              <p>{p.shortDescription}</p>
              <p className="price">
                {price === undefined
                  ? "Unavailable in " + currency
                  : money(price, currency)}{" "}
                <small>excl. VAT</small>
              </p>
              <p>
                {p.inStock} available
                {p.allowSellingWhenOutOfStock ? " · Backorders welcome" : ""}
              </p>
              <label>
                Quantity for {p.name}
                <input
                  aria-label={"Quantity for " + p.name}
                  type="number"
                  min="0"
                  step="1"
                  value={quantities[p.id] || 0}
                  onChange={(e) => setQuantity(p.id, Number(e.target.value))}
                />
              </label>
            </article>
          );
        })}
      </div>
    </>
  );
}
