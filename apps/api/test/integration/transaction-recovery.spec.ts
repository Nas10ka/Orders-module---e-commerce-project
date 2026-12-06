import { ClientSession, MongoServerError } from "mongodb";
import { Harness } from "../support/replica-set";
import { review, place, one } from "../support/orders";
import { Mongo } from "../../src/db/mongo.module";
import { transaction } from "../../src/db/transaction";
import { Problem } from "../../src/http/problem.filter";
describe("US1 V5 transaction acknowledgement recovery", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await h.close();
  });
  test("lost commit acknowledgement retries commit and returns one owned creation", async () => {
    const basket = one(),
      r = await review(h, basket),
      input = { ...basket, reviewToken: r.body.reviewToken };
    const original = ClientSession.prototype.commitTransaction;
    let interrupted = false;
    jest
      .spyOn(ClientSession.prototype, "commitTransaction")
      .mockImplementation(async function (this: ClientSession, options) {
        await original.call(this, options);
        if (!interrupted) {
          interrupted = true;
          const e = new MongoServerError({
            message: "Lost commit acknowledgement",
          });
          e.addErrorLabel("UnknownTransactionCommitResult");
          throw e;
        }
      });
    const a = await place(h, input, "ack"),
      b = await place(h, input, "ack");
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(a.body).toEqual(b.body);
    expect(await h.db.collection("orders").countDocuments()).toBe(1);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(0);
  });
  test("unresolved outcome returns retry same key, owned saved result wins", async () => {
    const mongo = h.app.get(Mongo),
      session = mongo.client.startSession();
    const e = new MongoServerError({ message: "Unknown transport outcome" });
    e.addErrorLabel("UnknownTransactionCommitResult");
    jest.spyOn(session, "withTransaction").mockRejectedValue(e);
    jest.spyOn(mongo.client, "startSession").mockReturnValue(session);
    await expect(
      transaction(
        mongo,
        async () => 1,
        async () => undefined,
      ),
    ).rejects.toMatchObject({ response: { code: "RETRY_SAME_KEY" } });
    jest.restoreAllMocks();
    const second = mongo.client.startSession();
    jest.spyOn(second, "withTransaction").mockRejectedValue(e);
    jest.spyOn(mongo.client, "startSession").mockReturnValue(second);
    expect(
      await transaction(
        mongo,
        async () => 1,
        async () => 42,
      ),
    ).toBe(42);
  });
});
