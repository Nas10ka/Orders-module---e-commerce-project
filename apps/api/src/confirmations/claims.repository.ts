import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { ConfirmationRecord } from "./confirmation.record";
@Injectable()
export class ClaimsRepository {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
  ) {}
  async claim() {
    const now = this.clock.now();
    return this.mongo
      .collection<ConfirmationRecord>("confirmations")
      .findOneAndUpdate(
        {
          $or: [
            { state: "pending", nextAttemptAt: { $lte: new Date(now) } },
            { state: "leased", leaseUntil: { $lte: new Date(now) } },
          ],
        },
        {
          $set: {
            state: "leased",
            leaseToken: randomUUID(),
            leaseUntil: new Date(now + 10000),
          },
          $inc: { attemptCount: 1 },
        },
        {
          returnDocument: "after",
          sort: { nextAttemptAt: 1 },
          writeConcern: { w: "majority" },
        },
      );
  }
  private identity(job: ConfirmationRecord) {
    return {
      _id: job._id,
      state: "leased" as const,
      leaseToken: job.leaseToken,
    };
  }
  async delivered(job: ConfirmationRecord) {
    const r = await this.mongo
      .collection<ConfirmationRecord>("confirmations")
      .updateOne(
        this.identity(job),
        {
          $set: { state: "delivered", deliveredAt: new Date(this.clock.now()) },
          $unset: { leaseToken: "", leaseUntil: "", lastError: "" },
        },
        { writeConcern: { w: "majority" } },
      );
    return r.modifiedCount === 1;
  }
  async failed(job: ConfirmationRecord, error: unknown) {
    return this.mongo
      .collection<ConfirmationRecord>("confirmations")
      .updateOne(
        this.identity(job),
        {
          $set: {
            state: "pending",
            nextAttemptAt: new Date(
              this.clock.now() +
                Math.min(8000, 1000 * 2 ** Math.min(3, job.attemptCount - 1)),
            ),
            lastError:
              error instanceof Error ? error.message : "Delivery failed",
          },
          $unset: { leaseToken: "", leaseUntil: "" },
        },
        { writeConcern: { w: "majority" } },
      );
  }
}
