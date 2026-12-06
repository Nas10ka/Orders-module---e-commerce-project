import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { Clock } from "../shared/clock";
import { ExpireOrderService } from "../orders/expire-order.service";
import { OrderRecord } from "../orders/order.record";
@Injectable()
export class ExpiryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private stopped = false;
  private active?: Promise<void>;
  constructor(
    private readonly mongo: Mongo,
    private readonly clock: Clock,
    private readonly expiry: ExpireOrderService,
  ) {}
  onModuleInit() {
    this.stopped = false;
    this.timer = setInterval(() => this.launch(), 1000);
    this.launch();
  }
  private launch() {
    if (!this.running && !this.stopped)
      this.active = this.tick().catch((e) =>
        console.error("Expiry scan failed", e),
      );
  }
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      let count = 0;
      do {
        const due = await this.mongo
          .collection<OrderRecord>("orders")
          .find({
            orderStatus: "awaiting_payment",
            expiresAt: { $lte: new Date(this.clock.now()) },
          })
          .sort({ expiresAt: 1 })
          .limit(100)
          .toArray();
        count = due.length;
        for (const o of due) {
          if (this.stopped) break;
          await this.expiry.expire(o._id);
        }
      } while (count === 100 && !this.stopped);
    } finally {
      this.running = false;
    }
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearInterval(this.timer);
    await this.active;
  }
}
