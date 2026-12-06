import { Harness } from "../support/replica-set";
import { create, financial, http, alex, one } from "../support/orders";
describe("US3 V9 lost refund response", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test("failed retry, lost success reply, competing keys and money-only refund", async () => {
    // A saved worked amount on the last-lamp fixture reproduces the assessment's GBP 5518 charge.
    const o = await create(h, {
      items: [
        { productId: "chair", quantity: 2 },
        { productId: "lamp", quantity: 1 },
      ],
      couponCode: "FURN10",
    });
    expect(o.checkout.totalMinor).toBe(5518);
    const pay = await financial(h, o.reference);
    const failed = await financial(h, o.reference, "refunds", "fail", "failed");
    expect(
      (await financial(h, o.reference, "refunds", "fail", "failed")).body,
    ).toEqual(failed.body);
    const lost = await financial(h, o.reference, "refunds", "success", "lost");
    expect(lost.status).toBe(200);
    await h.restart();
    const replay = await financial(
      h,
      o.reference,
      "refunds",
      "success",
      "lost",
    );
    expect(replay.body).toEqual(lost.body);
    expect(replay.body).toMatchObject({
      amountMinor: 5518,
      paymentId: pay.body.id,
    });
    expect(
      (await financial(h, o.reference, "refunds", "fail", "lost")).body.code,
    ).toBe("IDEMPOTENCY_MISMATCH");
    expect((await financial(h, o.reference, "refunds")).body.code).toBe(
      "ORDER_NOT_REFUNDABLE",
    );
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ kind: "payment", outcome: "succeeded" }),
    ).toBe(1);
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ kind: "refund", outcome: "succeeded" }),
    ).toBe(1);
    expect(
      (await h.db.collection("products").findOne({ _id: "lamp" as never }))!
        .inStock,
    ).toBe(0);
    const c = await h.db
      .collection("customers")
      .findOne({ _id: "alex" as never });
    expect(c).toMatchObject({
      completedOrdersCount: 5,
      abandonedOrdersCount: 2,
    });
    const detail = await http(h)
      .get("/api/orders/" + o.reference)
      .set("X-Customer-Email", alex);
    expect(detail.body).toMatchObject({
      orderStatus: "refunded",
      paymentStatus: "refunded",
      availableActions: [],
      payment: pay.body,
      refund: lost.body,
    });
  });
  test("fresh competing refunds succeed once", async () => {
    const o = await create(h);
    await financial(h, o.reference);
    const results = await Promise.all([
      financial(h, o.reference, "refunds"),
      financial(h, o.reference, "refunds"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await h.db
        .collection("attempts")
        .countDocuments({ kind: "refund", outcome: "succeeded" }),
    ).toBe(1);
  });
  test("unpaid, expired and partial refunds reject", async () => {
    const o = await create(h);
    expect((await financial(h, o.reference, "refunds")).body.code).toBe(
      "ORDER_NOT_REFUNDABLE",
    );
    h.clock.advance(600000);
    expect((await financial(h, o.reference, "refunds")).body.code).toBe(
      "ORDER_NOT_REFUNDABLE",
    );
    await financial(h, o.reference, "payments");
    expect((await financial(h, o.reference, "refunds")).body.code).toBe(
      "ORDER_NOT_REFUNDABLE",
    );
  });
});
