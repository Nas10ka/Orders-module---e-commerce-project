import { Injectable } from "@nestjs/common";
import { ClientSession } from "mongodb";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { OrderRecord, createdOrder, lifecycle } from "./order.record";
import { AttemptRecord, publicAttempt } from "./attempt.record";
import { ConfirmationRecord } from "../confirmations/confirmation.record";
import { Problem } from "../http/problem.filter";
@Injectable()
export class DetailQuery {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
  ) {}
  async owned(owner: string, reference: string, session?: ClientSession) {
    const o = await this.mongo
      .collection<OrderRecord>("orders")
      .findOne({ _id: reference, customerId: owner }, { session });
    if (!o) throw new Problem(404, "ORDER_NOT_FOUND", "Order not found.");
    return o;
  }
  async detail(owner: string, reference: string) {
    const o = await this.owned(owner, reference);
    const attempt = async (id?: string) => {
      if (!id) return null;
      const a = await this.mongo
        .collection<AttemptRecord>("attempts")
        .findOne({ _id: id });
      return a ? publicAttempt(a) : null;
    };
    const c = await this.mongo
      .collection<ConfirmationRecord>("confirmations")
      .findOne({ _id: o._id });
    return {
      ...createdOrder(o),
      checkout: o.checkout,
      ...lifecycle(o, this.clock.now()),
      lastPaymentAttempt: await attempt(o.lastPaymentAttemptId),
      payment: await attempt(o.paymentId),
      lastRefundAttempt: await attempt(o.lastRefundAttemptId),
      refund: await attempt(o.refundId),
      confirmation: c
        ? {
            status: c.state === "delivered" ? "delivered" : "pending",
            recipient: c.payload.recipient,
            attemptCount: c.attemptCount,
            nextAttemptAt: c.nextAttemptAt.toISOString(),
            deliveredAt: c.deliveredAt ? c.deliveredAt.toISOString() : null,
            lastError: c.lastError ?? null,
          }
        : null,
    };
  }
}
