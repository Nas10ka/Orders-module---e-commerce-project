import { Injectable } from "@nestjs/common";
import { ClientSession } from "mongodb";
import { Mongo } from "../db/mongo.module";
import { CustomerRecord } from "../customers/customer.record";
import { ProductRecord } from "../catalogue/product.record";
import { normalizeBasket, priceCheckout } from "./pricing";
import { digest } from "../orders/idempotency";
@Injectable()
export class ReviewService {
  constructor(private readonly mongo: Mongo) {}
  async review(
    customer: CustomerRecord,
    input: unknown,
    session?: ClientSession,
  ) {
    const basket = normalizeBasket(input);
    const products = await this.mongo
      .collection<ProductRecord>("products")
      .find({ _id: { $in: basket.items.map((i) => i.productId) } }, { session })
      .toArray();
    const checkout = priceCheckout(customer, products, basket);
    return {
      reviewToken: "v1:" + digest({ owner: customer._id, basket, checkout }),
      checkout,
    };
  }
}
