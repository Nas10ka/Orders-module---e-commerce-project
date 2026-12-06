import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import { INestApplication } from "@nestjs/common";
import { MongoClient, Db } from "mongodb";
import { AppModule } from "../../src/app.module";
import { Mongo } from "../../src/db/mongo.module";
import { Clock, ControlledClock } from "../../src/shared/clock";
import { createIndexes } from "../../src/db/indexes";
import { seed } from "../../src/db/init";
import { ProblemFilter } from "../../src/http/problem.filter";
export class Harness {
  app!: INestApplication;
  client!: MongoClient;
  db!: Db;
  mongo!: Mongo;
  clock = new ControlledClock(Date.UTC(2026, 11, 6, 12));
  database = "test_" + randomUUID().replaceAll("-", "");
  async start() {
    const uri =
      process.env.MONGODB_URI ||
      "mongodb://localhost:27017/orders?replicaSet=rs0";
    this.client = new MongoClient(uri);
    await this.client.connect();
    this.db = this.client.db(this.database);
    await createIndexes(this.db);
    await seed(this.db);
    await this.restart();
    return this;
  }
  async restart() {
    if (this.app) await this.app.close();
    this.mongo = new Mongo();
    this.mongo.client = this.client;
    this.mongo.db = this.db;
    // NestFactory accepts a dynamic module whose explicit providers replace infrastructure for isolated tests.
    const { Module } = await import("@nestjs/common");
    @Module({ imports: [AppModule] })
    class TestModule {}
    this.app = await NestFactory.create(TestModule, { logger: false });
    const dbProvider = this.app.get(Mongo);
    dbProvider.db = dbProvider.client.db(this.database);
    const clockProvider = this.app.get(Clock);
    clockProvider.now = () => this.clock.now();
    this.app.setGlobalPrefix("api");
    this.app.useGlobalFilters(new ProblemFilter());
    this.app.use(
      (
        _req: unknown,
        res: { setHeader: (k: string, v: string) => void },
        next: () => void,
      ) => {
        res.setHeader("Cache-Control", "no-store");
        next();
      },
    );
    await this.app.init();
  }
  async close() {
    if (this.app) {
      const server = this.app.getHttpServer?.() as
        | { closeAllConnections?: () => void }
        | undefined;
      server?.closeAllConnections?.();
      await this.app.close();
    }
    if (this.db) await this.db.dropDatabase();
    if (this.client) await this.client.close();
  }
}
export async function waitFor(check: () => Promise<boolean>, limit = 5000) {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > limit)
      throw new Error(`Condition exceeded ${limit} ms`);
    await new Promise((r) => setTimeout(r, 25));
  }
  return Date.now() - start;
}
