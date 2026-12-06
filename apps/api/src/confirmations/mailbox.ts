import { Injectable } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { ConfirmationPayload } from "./confirmation.record";
export interface Receipt extends Omit<ConfirmationPayload, "orderReference"> {
  _id: string;
  deliveredAt: Date;
}
@Injectable()
export class Mailbox {
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
  ) {}
  async deliver(payload: ConfirmationPayload) {
    if ((process.env.MAILBOX_MODE || "deliver") === "paused")
      throw new Error("Mailbox delivery paused");
    const { _id, ...receipt } = {
      _id: payload.orderReference,
      recipient: payload.recipient,
      paymentId: payload.paymentId,
      paidAt: payload.paidAt,
      checkout: payload.checkout,
      deliveredAt: new Date(this.clock.now()),
    };
    const mailbox = this.mongo.collection<Receipt>("mailbox");
    try {
      await mailbox.updateOne(
        { _id },
        { $setOnInsert: receipt },
        { upsert: true, writeConcern: { w: "majority" } },
      );
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
    const saved = await mailbox.findOne({ _id });
    if (
      !saved ||
      saved.paymentId !== payload.paymentId ||
      saved.recipient !== payload.recipient
    )
      throw new Error("Mailbox identity mismatch");
  }
}
