import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Decimal128, MongoClient, Db } from "mongodb";
import { createIndexes } from "./indexes";
export async function seed(
  db: Db,
  directory = process.env.FIXTURES_DIR || resolve("fixtures"),
) {
  for (const name of ["customers", "products"]) {
    const records = JSON.parse(
      await readFile(resolve(directory, `${name}.json`), "utf8"),
      (key: string, value: unknown, context?: { source?: string }) =>
        key === "discountPercentage" && typeof value === "number"
          ? (context?.source ?? String(value))
          : value,
    );
    for (const source of records) {
      const { id, ...record } = source;
      record._id ??= String(id);
      record.revision ??= 0;
      if (name === "customers") {
        record.emailKey = record.email.trim().toLowerCase();
        record.discountCoupons = record.discountCoupons.map(
          (c: Record<string, unknown>) => ({
            ...c,
            discountPercentage: Decimal128.fromString(
              String(c.discountPercentage),
            ),
          }),
        );
      }
      await db
        .collection<{ _id: string }>(name)
        .updateOne(
          { _id: record._id },
          { $setOnInsert: record },
          { upsert: true },
        );
    }
  }
}
async function initialize() {
  const uri =
    process.env.MONGODB_URI || "mongodb://mongo:27017/orders?replicaSet=rs0";
  const direct = new MongoClient(
    uri.replace(/\?.*$/, "?directConnection=true"),
    { serverSelectionTimeoutMS: 2000 },
  );
  for (let i = 0; ; i++) {
    try {
      await direct.connect();
      await direct.db("admin").command({ ping: 1 });
      break;
    } catch (e) {
      if (i >= 60) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  try {
    await direct.db("admin").command({ replSetGetStatus: 1 });
  } catch (e) {
    if ((e as { code: number }).code !== 94) throw e;
    await direct
      .db("admin")
      .command({
        replSetInitiate: {
          _id: "rs0",
          members: [{ _id: 0, host: "mongo:27017" }],
        },
      });
  }
  await direct.close();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 60000 });
  try {
    await client.connect();
    await createIndexes(client.db());
    await seed(client.db());
    console.log("Replica set, indexes and insert-only fixtures ready.");
  } finally {
    await client.close();
  }
}
if (require.main === module)
  initialize().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
