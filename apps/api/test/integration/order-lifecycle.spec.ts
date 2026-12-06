import { Harness } from "../support/replica-set";
import {
  create,
  financial,
  place,
  review,
  one,
  alex,
  bea,
  http,
} from "../support/orders";
import { ExpireOrderService } from "../../src/orders/expire-order.service";
describe("Assessment V4 V7 V9 complete lifecycle", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test("5 / 3 historical counts survive refund, restarts and every replay", async () => {
    const paid = await create(h, one());
    const pay = await financial(
      h,
      paid.reference,
      "payments",
      "success",
      "pay",
    );
    const unpaid = await create(h, one("shelf", 3));
    h.clock.advance(600000);
    await h.app.get(ExpireOrderService).expire(unpaid.reference);
    const refund = await financial(
      h,
      paid.reference,
      "refunds",
      "success",
      "refund",
    );
    await h.restart();
    expect((await place(h, paid.input, paid.key)).body.reference).toBe(
      paid.reference,
    );
    expect((await place(h, unpaid.input, unpaid.key)).body.reference).toBe(
      unpaid.reference,
    );
    expect(
      (await financial(h, paid.reference, "payments", "success", "pay")).body,
    ).toEqual(pay.body);
    expect(
      (await financial(h, paid.reference, "refunds", "success", "refund")).body,
    ).toEqual(refund.body);
    await h.app.get(ExpireOrderService).expire(unpaid.reference);
    expect(
      await h.db.collection("customers").findOne({ _id: "alex" as never }),
    ).toMatchObject({ completedOrdersCount: 5, abandonedOrdersCount: 3 });
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(0);
    expect(
      (await h.db.collection("products").findOne({ _id: "shelf" as never }))!
        .inStock,
    ).toBe(1);
    expect(
      (
        await http(h).get("/api/orders").set("X-Customer-Email", alex)
      ).body.orders
        .map((o: { orderStatus: string }) => o.orderStatus)
        .sort(),
    ).toEqual(["expired", "refunded"]);
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ outcome: "succeeded" }),
    ).toBe(2);
  });
  test.each(["expire", "refund"])(
    "fresh last-unit race ending in %s",
    async (end) => {
      const [a, b] = await Promise.all([
        review(h, one(), alex),
        review(h, one(), bea),
      ]);
      const [x, y] = await Promise.all([
        place(h, { ...one(), reviewToken: a.body.reviewToken }, "a", alex),
        place(h, { ...one(), reviewToken: b.body.reviewToken }, "b", bea),
      ]);
      expect([x.status, y.status].sort()).toEqual([201, 409]);
      const winner = x.status === 201 ? x : y,
        email = x.status === 201 ? alex : bea;
      if (end === "expire") {
        h.clock.advance(600000);
        await h.app.get(ExpireOrderService).expire(winner.body.reference);
        await create(h, one(), email === alex ? bea : alex);
      } else {
        await financial(
          h,
          winner.body.reference,
          "payments",
          "success",
          "p",
          email,
        );
        await financial(
          h,
          winner.body.reference,
          "refunds",
          "success",
          "r",
          email,
        );
      }
      expect(
        (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
          .inStock,
      ).toBe(0);
    },
  );
});
