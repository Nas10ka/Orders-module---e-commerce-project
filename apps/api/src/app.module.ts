import { RefundsController } from "./orders/refunds.controller";
import { HistoryController } from "./orders/history.controller";
import { HistoryQuery } from "./orders/history.query";
import { RefundService } from "./orders/refund.service";
import { PaymentsController } from "./orders/payments.controller";
import { DetailController } from "./orders/detail.controller";
import { PaymentService } from "./orders/payment.service";
import { DetailQuery } from "./orders/detail.query";
import { AttemptsRepository } from "./orders/attempts.repository";
import { Controller, Get, Module } from "@nestjs/common";
import { MongoModule, Mongo } from "./db/mongo.module";
import { CustomerScope } from "./http/customer-scope";
import { ReviewService } from "./checkout/review.service";
import { ReviewsController } from "./checkout/reviews.controller";
import { CatalogueController } from "./catalogue/catalogue.controller";
import { CreateOrderService } from "./orders/create-order.service";
import { CreateOrderController } from "./orders/create-order.controller";
import { ExpireOrderService } from "./orders/expire-order.service";
import { MailboxController } from "./confirmations/mailbox.controller";
import { MailboxQuery } from "./confirmations/mailbox.query";
@Controller("health")
class HealthController {
  constructor(private readonly mongo: Mongo) {}
  @Get() async get() {
    await this.mongo.db.command({ ping: 1 });
    return { ready: true };
  }
}
@Module({
  imports: [MongoModule],
  controllers: [
    HealthController,
    CatalogueController,
    ReviewsController,
    CreateOrderController,
    DetailController,
    PaymentsController,
    HistoryController,
    RefundsController,
    MailboxController,
  ],
  providers: [
    CustomerScope,
    ReviewService,
    CreateOrderService,
    ExpireOrderService,
    AttemptsRepository,
    DetailQuery,
    PaymentService,
    RefundService,
    HistoryQuery,
    MailboxQuery,
  ],
  exports: [ExpireOrderService],
})
export class AppModule {}
