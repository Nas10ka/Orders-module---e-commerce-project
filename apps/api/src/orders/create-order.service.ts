import { Injectable } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { CustomerScope } from "../http/customer-scope";
import { ReviewService } from "../checkout/review.service";
import { normalizeBasket } from "../checkout/pricing";
import { Placement } from "../checkout/checkout.record";
import { Clock } from "../shared/clock";
import { digest, requireKey, sameIntent } from "./idempotency";
import {
  OrderRecord,
  createdOrder,
  generateOrderReference,
} from "./order.record";
import { CustomerRecord } from "../customers/customer.record";
import { ProductRecord } from "../catalogue/product.record";
import { transaction } from "../db/transaction";
import { Problem } from "../http/problem.filter";
@Injectable()
export class CreateOrderService {
  constructor(
    private readonly mongo: Mongo,
    private readonly scope: CustomerScope,
    private readonly reviews: ReviewService,
    private readonly clock: Clock,
  ) {}
  async create(email: unknown, input: unknown, keyInput: unknown) {
    const owner = await this.scope.resolve(email),
      key = requireKey(keyInput),
      body = normalizeBasket(input, true) as Placement,
      requestDigest = digest(body);
    const orders = this.mongo.collection<OrderRecord>("orders");
    const lookup = async () => {
      const saved = await orders.findOne({
        customerId: owner._id,
        creationKey: key,
      });
      if (!saved) return undefined;
      sameIntent(saved.requestDigest, requestDigest);
      return { replay: true, result: createdOrder(saved) };
    };
    const saved = await lookup();
    if (saved) return saved;
    return transaction(
      this.mongo,
      async (session) => {
        const existing = await orders.findOne(
          { customerId: owner._id, creationKey: key },
          { session },
        );
        if (existing) {
          sameIntent(existing.requestDigest, requestDigest);
          return { replay: true, result: createdOrder(existing) };
        }
        const customer = await this.mongo
          .collection<CustomerRecord>("customers")
          .findOneAndUpdate(
            { _id: owner._id },
            { $inc: { revision: 1 } },
            { session, returnDocument: "after" },
          );
        if (!customer)
          throw new Problem(
            404,
            "CUSTOMER_NOT_FOUND",
            "Sample customer not found.",
          );
        for (const item of body.items)
          await this.mongo
            .collection<ProductRecord>("products")
            .updateOne(
              { _id: item.productId },
              { $inc: { revision: 1 } },
              { session },
            );
        const { reviewToken, ...basket } = body;
        const current = await this.reviews.review(customer, basket, session);
        if (current.reviewToken !== reviewToken)
          throw new Problem(
            409,
            "REVIEW_CHANGED",
            "Review changed. Check the revised breakdown and confirm again.",
            { review: current },
          );
        for (const line of current.checkout.lines)
          await this.mongo
            .collection<ProductRecord>("products")
            .updateOne(
              { _id: line.productId },
              { $inc: { inStock: -line.reservedQuantity } },
              { session },
            );
        const now = this.clock.now();
        let reference = "";
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = generateOrderReference();
          const exists = await orders.findOne(
            { _id: candidate },
            { session, projection: { _id: 1 } },
          );
          if (!exists) {
            reference = candidate;
            break;
          }
        }
        if (!reference)
          throw new Problem(
            503,
            "RETRY_SAME_KEY",
            "Could not allocate an order reference. Retry the original request and key.",
          );
        const order: OrderRecord = {
          _id: reference,
          customerId: owner._id,
          creationKey: key,
          requestDigest,
          createdAt: new Date(now),
          expiresAt: new Date(now + 600000),
          checkout: current.checkout,
          orderStatus: "awaiting_payment",
          revision: 0,
        };
        await orders.insertOne(order, { session });
        return { replay: false, result: createdOrder(order) };
      },
      lookup,
    );
  }
}
