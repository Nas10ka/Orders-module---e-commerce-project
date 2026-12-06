import { Harness } from "../support/replica-set";
import { seed } from "../../src/db/init";
describe("Foundations insert-only initialization", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await new Harness().start();
  });
  afterAll(async () => h?.close());
  test("repeat init preserves live stock, counts, orders and pending delivery", async () => {
    await h.db
      .collection("products")
      .updateOne({ _id: "lamp" as never }, { $set: { inStock: 0 } });
    await h.db
      .collection("customers")
      .updateOne(
        { _id: "alex" as never },
        { $inc: { completedOrdersCount: 1 } },
      );
    await h.db
      .collection("orders")
      .insertOne({ _id: "sentinel" as never, preserved: true });
    await h.db
      .collection("confirmations")
      .insertOne({ _id: "pending" as never, state: "pending" });
    await seed(h.db);
    await seed(h.db);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(0);
    expect(
      (await h.db.collection("customers").findOne({ _id: "alex" as never }))!
        .completedOrdersCount,
    ).toBe(5);
    expect(await h.db.collection("orders").countDocuments()).toBe(1);
    expect(await h.db.collection("confirmations").countDocuments()).toBe(1);
  });
});
