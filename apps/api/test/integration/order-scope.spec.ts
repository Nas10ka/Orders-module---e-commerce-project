import { Harness } from "../support/replica-set";
import { create, financial, http, alex, bea, one } from "../support/orders";
import { ExpireOrderService } from "../../src/orders/expire-order.service";
describe("US3 V10 selected customer scope and stable ordering", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await new Harness().start();
  });
  afterAll(async () => h.close());
  test("equal-date ties, states, saved details and foreign references", async () => {
    const a = await create(h, one("chair"));
    const b = await create(h, one("chair"));
    const foreign = await create(h, one("chair"), bea);
    await financial(h, a.reference);
    await financial(h, a.reference, "refunds");
    h.clock.advance(600000);
    await h.app.get(ExpireOrderService).expire(b.reference);
    const list = await http(h)
      .get("/api/orders")
      .set("X-Customer-Email", alex)
      .expect(200);
    expect(
      list.body.orders.map((o: { reference: string }) => o.reference),
    ).toEqual([a.reference, b.reference].sort().reverse());
    expect(
      list.body.orders
        .map((o: { orderStatus: string }) => o.orderStatus)
        .sort(),
    ).toEqual(["expired", "refunded"]);
    const before = await h.db.collection("attempts").countDocuments();
    for (const kind of ["detail", "payments", "refunds"]) {
      const responses = [];
      for (const ref of [foreign.reference, "absent"]) {
        const r =
          kind === "detail"
            ? await http(h)
                .get("/api/orders/" + ref)
                .set("X-Customer-Email", alex)
            : await financial(h, ref, kind, "success", "owner-key", alex);
        expect(r.status).toBe(404);
        responses.push(r.body);
      }
      expect(responses[0]).toEqual(responses[1]);
    }
    expect(await h.db.collection("attempts").countDocuments()).toBe(before);
    expect(
      (
        await http(h)
          .get("/api/orders")
          .set("X-Customer-Email", "empty@example.test")
      ).body.orders,
    ).toEqual([]);
  });
});
