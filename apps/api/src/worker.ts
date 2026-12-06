import "reflect-metadata";
import { writeFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import { WorkerModule } from "./worker.module";
export async function bootstrapWorker() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  const heartbeat = setInterval(
    () => writeFileSync("/tmp/orders-worker-ready", String(Date.now())),
    1000,
  );
  const close = app.close.bind(app);
  app.close = async () => {
    clearInterval(heartbeat);
    await close();
  };
  return app;
}
if (require.main === module) void bootstrapWorker();
