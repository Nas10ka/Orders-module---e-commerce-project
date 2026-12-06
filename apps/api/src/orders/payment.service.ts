import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { CustomerScope } from "../http/customer-scope";
import { CustomerRecord } from "../customers/customer.record";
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
import { ExpireOrderService } from "./expire-order.service";
import { transaction } from "../db/transaction";
import {
  confirmation,
  ConfirmationRecord,
} from "../confirmations/confirmation.record";
@Injectable()
export class PaymentService {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
    private readonly scope: CustomerScope,
    private readonly detail: DetailQuery,
    private readonly attempts: AttemptsRepository,
    private readonly expiry: ExpireOrderService,
  ) {}
  async pay(
    email: unknown,
    reference: string,
    body: unknown,
    keyInput: unknown,
  ) {
    const owner = await this.scope.resolve(email);
    await this.detail.owned(owner._id, reference);
    const key = requireKey(keyInput),
      simulate = simulation(body, "payment"),
      requestDigest = financialDigest("payment", reference, simulate);
    const lookup = async () => {
      await this.detail.owned(owner._id, reference);
      return this.attempts.replay(reference, "payment", key, requestDigest);
    };
    const saved = await lookup();
    if (saved) return saved;
    const result = await transaction(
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
          "payment",
          key,
          requestDigest,
          session,
        );
        if (replay) return replay;
        const now = this.clock.now();
        if (order.orderStatus === "expired") return "expired" as const;
        if (order.orderStatus !== "awaiting_payment")
          throw new Problem(
            409,
            "ORDER_NOT_PAYABLE",
            "Order cannot accept a new payment.",
          );
        if (await this.expiry.transition(order, now, session))
          return "expired" as const;
        const attempt: AttemptRecord = {
          _id: randomUUID(),
          orderReference: reference,
          kind: "payment",
          key,
          requestDigest,
          outcome: simulate === "success" ? "succeeded" : "declined",
          amountMinor: order.checkout.totalMinor,
          currency: order.checkout.customer.orderCurrency,
          recordedAt: new Date(now),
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
                lastPaymentAttemptId: attempt._id,
                ...(simulate === "success"
                  ? {
                      orderStatus: "confirmed" as const,
                      paymentId: attempt._id,
                    }
                  : {}),
              },
            },
            { session },
          );
        if (simulate === "success") {
          await this.mongo
            .collection<CustomerRecord>("customers")
            .updateOne(
              { _id: owner._id },
              { $inc: { completedOrdersCount: 1, revision: 1 } },
              { session },
            );
          await this.mongo
            .collection<ConfirmationRecord>("confirmations")
            .insertOne(confirmation(order, attempt), { session });
        }
        return publicAttempt(attempt);
      },
      lookup,
    );
    if (result === "expired")
      throw new Problem(
        409,
        "ORDER_EXPIRED",
        "The payment deadline has passed.",
      );
    return result;
  }
}
