import { Injectable } from "@nestjs/common";
import { ClientSession } from "mongodb";
import { Mongo } from "../db/mongo.module";
import { transaction } from "../db/transaction";
import { Clock } from "../shared/clock";
import { OrderRecord } from "./order.record";
import { ProductRecord } from "../catalogue/product.record";
import { CustomerRecord } from "../customers/customer.record";
@Injectable()
export class ExpireOrderService {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
  ) {}
  async transition(order: OrderRecord, now: number, session: ClientSession) {
    if (
      order.orderStatus !== "awaiting_payment" ||
      order.expiresAt.getTime() > now
    )
      return false;
    await this.mongo
      .collection<OrderRecord>("orders")
      .updateOne(
        { _id: order._id, orderStatus: "awaiting_payment" },
        { $set: { orderStatus: "expired", expiredAt: new Date(now) } },
        { session },
      );
    for (const l of [...order.checkout.lines].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    ))
      await this.mongo
        .collection<ProductRecord>("products")
        .updateOne(
          { _id: l.productId },
          { $inc: { inStock: l.reservedQuantity, revision: 1 } },
          { session },
        );
    await this.mongo
      .collection<CustomerRecord>("customers")
      .updateOne(
        { _id: order.customerId },
        { $inc: { abandonedOrdersCount: 1, revision: 1 } },
        { session },
      );
    return true;
  }
  async expire(reference: string) {
    return transaction(this.mongo, async (session) => {
      const o = await this.mongo
        .collection<OrderRecord>("orders")
        .findOneAndUpdate(
          { _id: reference, orderStatus: "awaiting_payment" },
          { $inc: { revision: 1 } },
          { session, returnDocument: "after" },
        );
      return o ? this.transition(o, this.clock.now(), session) : false;
    });
  }
}
