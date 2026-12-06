import {
  Global,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { MongoClient, Db, Document } from "mongodb";
import { Clock } from "../shared/clock";
@Injectable()
export class Mongo implements OnModuleInit, OnModuleDestroy {
  client: MongoClient;
  db: Db;
  constructor() {
    this.client = new MongoClient(
      process.env.MONGODB_URI ||
        "mongodb://localhost:27017/orders?replicaSet=rs0",
      { serverSelectionTimeoutMS: 10000 },
    );
    this.db = this.client.db(process.env.MONGODB_DATABASE || undefined);
  }
  collection<T extends Document>(name: string) {
    return this.db.collection<T>(name);
  }
  async onModuleInit() {
    await this.client.connect();
  }
  async onModuleDestroy() {
    await this.client.close();
  }
}
@Global()
@Module({ providers: [Mongo, Clock], exports: [Mongo, Clock] })
export class MongoModule {}
