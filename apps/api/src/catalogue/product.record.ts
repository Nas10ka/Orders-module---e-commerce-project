import { Category } from "../customers/customer.record";
export interface ProductRecord {
  _id: string;
  name: string;
  shortDescription: string;
  category: Category;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceList: { gbpMinor?: number; eurMinor?: number };
  revision: number;
}
