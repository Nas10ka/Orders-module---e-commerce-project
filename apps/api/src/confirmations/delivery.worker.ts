import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { ClaimsRepository } from "./claims.repository";
import { Mailbox } from "./mailbox";
@Injectable()
export class DeliveryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private stopped = false;
  private active?: Promise<void>;
  constructor(
    private readonly claims: ClaimsRepository,
    private readonly mailbox: Mailbox,
  ) {}
  onModuleInit() {
    this.stopped = false;
    this.timer = setInterval(() => this.launch(), 1000);
    this.launch();
  }
  private launch() {
    if (!this.running && !this.stopped)
      this.active = this.tick().catch((e) =>
        console.error("Delivery scan failed", e),
      );
  }
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      for (let i = 0; i < 100 && !this.stopped; i++) {
        const job = await this.claims.claim();
        if (!job) break;
        try {
          await this.mailbox.deliver(job.payload);
          await this.claims.delivered(job);
        } catch (e) {
          await this.claims.failed(job, e);
        }
      }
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
