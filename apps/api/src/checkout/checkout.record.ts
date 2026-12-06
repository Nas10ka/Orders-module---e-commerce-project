import { Category } from "../customers/customer.record";
export interface Basket {
  items: { productId: string; quantity: number }[];
  couponCode?: string;
}
export interface Placement extends Basket {
  reviewToken: string;
}
export interface CheckoutLine {
  productId: string;
  name: string;
  shortDescription: string;
  category: Category;
  quantity: number;
  reservedQuantity: number;
  backorderedQuantity: number;
  unitPriceMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}
export interface Checkout {
  customer: {
    email: string;
    deliveryCountry: "GB" | "IE";
    orderCurrency: "GBP" | "EUR";
  };
  coupon: {
    code: string;
    discountPercentage: string;
    category: Category;
  } | null;
  vatRatePercent: number;
  lines: CheckoutLine[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}
export interface Review {
  reviewToken: string;
  checkout: Checkout;
}
