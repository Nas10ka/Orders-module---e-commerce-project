import { Db } from "mongodb";
export async function createIndexes(db: Db) {
  await db
    .collection("customers")
    .createIndex({ emailKey: 1 }, { unique: true });
  await db
    .collection("orders")
    .createIndex({ customerId: 1, creationKey: 1 }, { unique: true });
  await db
    .collection("orders")
    .createIndex({ customerId: 1, createdAt: -1, _id: -1 });
  await db.collection("orders").createIndex({ orderStatus: 1, expiresAt: 1 });
  await db
    .collection("attempts")
    .createIndex({ orderReference: 1, kind: 1, key: 1 }, { unique: true });
  await db
    .collection("attempts")
    .createIndex(
      { orderReference: 1, kind: 1 },
      { unique: true, partialFilterExpression: { outcome: "succeeded" } },
    );
  await db
    .collection("confirmations")
    .createIndex({ state: 1, nextAttemptAt: 1 });
  await db.collection("confirmations").createIndex({ state: 1, leaseUntil: 1 });
  await db.createCollection("mailbox").catch((e: { code?: number }) => {
    if (e.code !== 48) throw e;
  });
}
