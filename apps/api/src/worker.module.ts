import { DeliveryWorker } from "./confirmations/delivery.worker";
import { Mailbox } from "./confirmations/mailbox";
import { ClaimsRepository } from "./confirmations/claims.repository";
import { Module } from "@nestjs/common";
import { MongoModule } from "./db/mongo.module";
import { ExpireOrderService } from "./orders/expire-order.service";
import { ExpiryWorker } from "./workers/expiry.worker";
@Module({
  imports: [MongoModule],
  providers: [
    ExpireOrderService,
    ExpiryWorker,
    ClaimsRepository,
    Mailbox,
    DeliveryWorker,
  ],
})
export class WorkerModule {}
