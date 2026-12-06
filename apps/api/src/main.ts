import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ProblemFilter } from "./http/problem.filter";
import { AppModule } from "./app.module";
export async function bootstrap(port = Number(process.env.PORT || 3000)) {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.useGlobalFilters(new ProblemFilter());
  app.use(
    (
      _req: unknown,
      res: { setHeader: (k: string, v: string) => void },
      next: () => void,
    ) => {
      res.setHeader("Cache-Control", "no-store");
      next();
    },
  );
  app.enableShutdownHooks();
  await app.listen(port, "0.0.0.0");
  return app;
}
if (require.main === module) void bootstrap();
