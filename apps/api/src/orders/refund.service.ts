import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { CustomerScope } from "../http/customer-scope";
import { Problem } from "../http/problem.filter";
import { DetailQuery } from "./detail.query";
import {
  AttemptsRepository,
  financialDigest,
  simulation,
} from "./attempts.repository";
import { requireKey } from "./idempotency";
import { OrderRecord } from "./order.record";
import { AttemptRecord, publicAttempt } from "./attempt.record";
import { transaction } from "../db/transaction";
@Injectable()
export class RefundService {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
    private readonly scope: CustomerScope,
    private readonly detail: DetailQuery,
    private readonly attempts: AttemptsRepository,
  ) {}
  async refund(
    email: unknown,
    reference: string,
    body: unknown,
    keyInput: unknown,
  ) {
    const owner = await this.scope.resolve(email);
    await this.detail.owned(owner._id, reference);
    const key = requireKey(keyInput),
      simulate = simulation(body, "refund"),
      requestDigest = financialDigest("refund", reference, simulate);
    const lookup = async () => {
      await this.detail.owned(owner._id, reference);
      return this.attempts.replay(reference, "refund", key, requestDigest);
    };
    const saved = await lookup();
    if (saved) return saved;
    return transaction(
      this.mongo,
      async (session) => {
        const order = await this.mongo
          .collection<OrderRecord>("orders")
          .findOneAndUpdate(
            { _id: reference, customerId: owner._id },
            { $inc: { revision: 1 } },
            { session, returnDocument: "after" },
          );
        if (!order)
          throw new Problem(404, "ORDER_NOT_FOUND", "Order not found.");
        const replay = await this.attempts.replay(
          reference,
          "refund",
          key,
          requestDigest,
          session,
        );
        if (replay) return replay;
        if (order.orderStatus !== "confirmed" || !order.paymentId)
          throw new Problem(
            409,
            "ORDER_NOT_REFUNDABLE",
            "Order has no refundable charge.",
          );
        const payment = await this.mongo
          .collection<AttemptRecord>("attempts")
          .findOne(
            { _id: order.paymentId, kind: "payment", outcome: "succeeded" },
            { session },
          );
        if (!payment) throw new Error("Missing successful charge");
        const attempt: AttemptRecord = {
          _id: randomUUID(),
          orderReference: reference,
          kind: "refund",
          key,
          requestDigest,
          paymentId: payment._id,
          outcome: simulate === "success" ? "succeeded" : "failed",
          amountMinor: payment.amountMinor,
          currency: payment.currency,
          recordedAt: new Date(this.clock.now()),
        };
        await this.mongo
          .collection<AttemptRecord>("attempts")
          .insertOne(attempt, { session });
        await this.mongo
          .collection<OrderRecord>("orders")
          .updateOne(
            { _id: reference },
            {
              $set: {
                lastRefundAttemptId: attempt._id,
                ...(simulate === "success"
                  ? { orderStatus: "refunded" as const, refundId: attempt._id }
                  : {}),
              },
            },
            { session },
          );
        return publicAttempt(attempt);
      },
      lookup,
    );
  }
}
