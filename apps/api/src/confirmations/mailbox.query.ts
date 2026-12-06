import { Injectable } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { OrderRecord } from "../orders/order.record";
import { Receipt } from "./mailbox";
@Injectable()
export class MailboxQuery {
  constructor(private readonly mongo: Mongo) {}
  async list(owner: string) {
    const owned = await this.mongo
      .collection<OrderRecord>("orders")
      .find({ customerId: owner }, { projection: { _id: 1 } })
      .toArray();
    if (!owned.length) return { receipts: [] };
    const refs = owned.map((o) => o._id);
    const receipts = await this.mongo
      .collection<Receipt>("mailbox")
      .find({ _id: { $in: refs } })
      .sort({ deliveredAt: -1, _id: -1 })
      .toArray();
    return {
      receipts: receipts.map((r) => ({
        orderReference: r._id,
        recipient: r.recipient,
        subject: `Order confirmation ${r._id}`,
        paymentId: r.paymentId,
        paidAt: r.paidAt.toISOString(),
        deliveredAt: r.deliveredAt.toISOString(),
        checkout: r.checkout,
      })),
    };
  }
}
