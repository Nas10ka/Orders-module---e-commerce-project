import { Harness } from "../support/replica-set";
import { create, financial, http, alex, bea, one } from "../support/orders";
describe("US2 V6 payment contract", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test("saved detail, decline, retry, exact replay and mismatch", async () => {
    const o = await create(h);
    const detail = () =>
      http(h)
        .get("/api/orders/" + o.reference)
        .set("X-Customer-Email", alex);
    const initial = await detail().expect(200);
    expect(initial.headers["cache-control"]).toBe("no-store");
    expect(initial.body).toMatchObject({
      checkout: o.checkout,
      paymentStatus: "unpaid",
      availableActions: ["pay"],
      payment: null,
    });
    const decline = await financial(
      h,
      o.reference,
      "payments",
      "decline",
      "decline",
    );
    expect(decline.status).toBe(200);
    expect(decline.body).toMatchObject({
      outcome: "declined",
      amountMinor: 5518,
      currency: "GBP",
    });
    expect((await detail()).body.lastPaymentAttempt.id).toBe(decline.body.id);
    const paid = await financial(h, o.reference, "payments", "success", "paid");
    expect(paid.status).toBe(200);
    expect((await detail()).body).toMatchObject({
      paymentStatus: "paid",
      availableActions: ["refund"],
      payment: paid.body,
    });
    expect(
      (await financial(h, o.reference, "payments", "decline", "decline")).body,
    ).toEqual(decline.body);
    expect(
      (await financial(h, o.reference, "payments", "success", "paid")).body,
    ).toEqual(paid.body);
    expect(
      (await financial(h, o.reference, "payments", "decline", "paid")).body
        .code,
    ).toBe("IDEMPOTENCY_MISMATCH");
    expect((await financial(h, o.reference)).body.code).toBe(
      "ORDER_NOT_PAYABLE",
    );
  });
  test("foreign and missing responses are identical, including owned keys", async () => {
    const o = await create(h);
    await financial(h, o.reference, "payments", "success", "owner-key");
    for (const route of ["", "/payments"]) {
      const responses = [];
      for (const ref of [o.reference, "absent"]) {
        const r = route
          ? await financial(h, ref, "payments", "success", "owner-key", bea)
          : await http(h)
              .get("/api/orders/" + ref)
              .set("X-Customer-Email", bea);
        expect(r.status).toBe(404);
        responses.push(r.body);
      }
      expect(responses[0]).toEqual(responses[1]);
    }
  });
  test("zero total and strict financial input", async () => {
    const o = await create(h, { ...one("chair"), couponCode: "FREE100" });
    for (const body of [
      {},
      { simulate: "fail" },
      { simulate: "success", amountMinor: 1 },
      { simulate: "success", currency: "EUR" },
    ])
      await http(h)
        .post(`/api/orders/${o.reference}/payments`)
        .set("X-Customer-Email", alex)
        .set("Idempotency-Key", "invalid")
        .send(body)
        .expect(400);
    await http(h)
      .post(`/api/orders/${o.reference}/payments`)
      .set("X-Customer-Email", alex)
      .send({ simulate: "success" })
      .expect(400);
    expect((await financial(h, o.reference)).body).toMatchObject({
      outcome: "succeeded",
      amountMinor: 0,
    });
  });
});
