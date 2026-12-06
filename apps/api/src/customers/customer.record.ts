import { Decimal128 } from "mongodb";
export type Category = "furniture" | "electronics" | null;
export interface CouponRecord {
  code: string;
  expired: boolean;
  discountPercentage: Decimal128;
  category: Category;
}
export interface CustomerRecord {
  _id: string;
  name: string;
  email: string;
  emailKey: string;
  deliveryCountry: string;
  orderCurrency: string;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  discountCoupons: CouponRecord[];
  revision: number;
}
