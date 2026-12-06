import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useDraft } from "../state/checkout-draft";
import { money } from "../components/OrderBreakdown";
import { QuantityControl } from "../components/QuantityControl";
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
    [customerCurrency, setCustomerCurrency] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setError("");
    setProducts([]);
    setCustomerCurrency(null);
    api<{ products: Product[]; customer: { orderCurrency: string } | null }>(
      "/catalogue",
    )
      .then((r) => {
        if (live) {
          setProducts(r.products);
          setCustomerCurrency(r.customer?.orderCurrency ?? null);
        }
      })
      .catch((e) => {
        if (live && e.code !== "STALE_OWNER") setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [epoch, email]);
  const currency = customerCurrency || "GBP";
  const priceFor = (p: Product) =>
    currency === "EUR" ? p.priceList.eurMinor : p.priceList.gbpMinor;
  const visibleProducts = customerCurrency
    ? products.filter((p) => priceFor(p) !== undefined)
    : products;
  const count = Object.values(quantities).reduce(
    (sum, q) => sum + Math.max(0, q),
    0,
  );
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
        {visibleProducts.map((p) => {
          const price = priceFor(p);
          const qty = quantities[p.id] || 0;
          const backordered =
            p.allowSellingWhenOutOfStock && qty > p.inStock
              ? qty - p.inStock
              : 0;
          return (
            <article key={p.id}>
              <div className="product-badges">
                <span className="category">{p.category || "Collection"}</span>
                <div className="status-row">
                  <span
                    className={
                      "status status-" +
                      (p.inStock > 1
                        ? "paid"
                        : p.inStock === 1
                          ? "unpaid"
                          : "expired")
                    }
                  >
                    {p.inStock > 1
                      ? "In stock"
                      : p.inStock === 1
                        ? "Low stock: 1 left"
                        : p.allowSellingWhenOutOfStock
                          ? "Backorder available"
                          : "Out of stock"}
                  </span>
                  {p.inStock > 0 && p.allowSellingWhenOutOfStock && (
                    <span className="status">Backorder available</span>
                  )}
                </div>
              </div>
              <h2>{p.name}</h2>
              <p>{p.shortDescription}</p>
              <div className="product-bottom">
                <p className={price === undefined ? "muted" : "price"}>
                  {price === undefined ? (
                    <span className="status status-expired">
                      {"Unavailable in " + currency}
                    </span>
                  ) : (
                    <>
                      {money(price, currency)} <small>excl. VAT</small>
                    </>
                  )}
                </p>
                <div className="quantity-row">
                  <span className="muted">Quantity</span>
                  <QuantityControl
                    name={p.name}
                    value={qty}
                    max={p.allowSellingWhenOutOfStock ? undefined : p.inStock}
                    onChange={(q) => setQuantity(p.id, q)}
                  />
                </div>
                {backordered > 0 && (
                  <p className="backorder-note">
                    {p.inStock > 0
                      ? `${p.inStock} in stock · ${backordered} backordered`
                      : `${backordered} backordered`}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {count > 0 && (
        <div className="basket-summary">
          <strong>{count} items in basket</strong>
          <Link className="button" to="/checkout">
            Review basket
          </Link>
        </div>
      )}
    </>
  );
}
