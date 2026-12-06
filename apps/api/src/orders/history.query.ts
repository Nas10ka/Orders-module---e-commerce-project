import { Injectable } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { OrderRecord, lifecycle } from "./order.record";
@Injectable()
export class HistoryQuery {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
  ) {}
  async list(owner: string) {
    const orders = await this.mongo
      .collection<OrderRecord>("orders")
      .find({ customerId: owner })
      .sort({ createdAt: -1, _id: -1 })
      .toArray();
    return {
      orders: orders.map((o) => {
        const { availableActions, ...statuses } = lifecycle(
          o,
          this.clock.now(),
        );
        return {
          reference: o._id,
          createdAt: o.createdAt.toISOString(),
          currency: o.checkout.customer.orderCurrency,
          totalMinor: o.checkout.totalMinor,
          ...statuses,
        };
      }),
    };
  }
}
