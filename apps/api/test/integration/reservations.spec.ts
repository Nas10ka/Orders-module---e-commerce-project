import { Harness } from "../support/replica-set";
import { review, place, create, one, alex, bea } from "../support/orders";
import { ExpireOrderService } from "../../src/orders/expire-order.service";
describe("US1 V4 atomic reservations", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test("independent clients race last lamp; losing basket rolls back; release once", async () => {
    const peer = new Harness();
    peer.database = h.database;
    await peer.start();
    try {
      const basket = {
        items: [
          { productId: "chair", quantity: 1 },
          { productId: "lamp", quantity: 1 },
        ],
      };
      const [a, b] = await Promise.all([
        review(h, basket, alex),
        review(peer, basket, bea),
      ]);
      const result = await Promise.all([
        place(h, { ...basket, reviewToken: a.body.reviewToken }, "a", alex),
        place(peer, { ...basket, reviewToken: b.body.reviewToken }, "b", bea),
      ]);
      expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(result.find((r) => r.status === 409)!.body.code).toBe(
        "INSUFFICIENT_STOCK",
      );
      expect(await peer.db.collection("orders").countDocuments()).toBe(1);
      expect(
        (await h.db.collection("products").findOne({ _id: "chair" as never }))!
          .inStock,
      ).toBe(29);
      const winner = result.find((r) => r.status === 201)!.body;
      h.clock.advance(600000);
      const expiry = h.app.get(ExpireOrderService);
      await Promise.all([
        expiry.expire(winner.reference),
        expiry.expire(winner.reference),
      ]);
      expect(
        (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
          .inStock,
      ).toBe(1);
      await create(h, one(), result[0].status === 201 ? bea : alex);
    } finally {
      await peer.app.close();
      await peer.client.close();
    }
  });
  test("partial and whole backorders release only held units", async () => {
    const a = await create(h, one("shelf", 3));
    expect(a.checkout.lines[0]).toMatchObject({
      reservedQuantity: 1,
      backorderedQuantity: 2,
    });
    const b = await create(h, one("shelf", 2));
    expect(b.checkout.lines[0].reservedQuantity).toBe(0);
    h.clock.advance(600000);
    await h.app.get(ExpireOrderService).expire(b.reference);
    await h.app.get(ExpireOrderService).expire(a.reference);
    expect(
      (await h.db.collection("products").findOne({ _id: "shelf" as never }))!
        .inStock,
    ).toBe(1);
  });
});
