import { Harness } from "../support/replica-set";
import { create, financial, http, worked } from "../support/orders";
import { ClaimsRepository } from "../../src/confirmations/claims.repository";
import { Mailbox } from "../../src/confirmations/mailbox";
import { Mongo } from "../../src/db/mongo.module";
import { Clock } from "../../src/shared/clock";
describe("Assessment V2 V5 V8 saved checkout across every surface", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await new Harness().start();
  });
  afterEach(async () => h.close());
  test.each([
    ["alex", 5518, 920, "GBP"],
    ["bea", 5656, 1058, "GBP"],
    ["cara", 5656, 1058, "EUR"],
  ])("%s immutable worked basket", async (id, total, vat, currency) => {
    const email = id + "@example.test",
      o = await create(h, worked, email);
    expect(o.checkout).toMatchObject({
      totalMinor: total,
      vatMinor: vat,
      discountMinor: 400,
      subtotalMinor: 4998,
    });
    await h.db
      .collection("customers")
      .updateOne(
        { _id: id as never },
        {
          $set: {
            email: "changed@example.test",
            deliveryCountry: "GB",
            orderCurrency: "EUR",
            "discountCoupons.0.expired": true,
          },
        },
      );
    await h.db
      .collection("products")
      .updateMany(
        {},
        {
          $set: {
            name: "Changed",
            shortDescription: "Changed",
            "priceList.gbpMinor": 1,
            "priceList.eurMinor": 1,
          },
        },
      );
    const pay = await financial(
      h,
      o.reference,
      "payments",
      "success",
      "pay",
      email,
    );
    expect(pay.body).toMatchObject({ amountMinor: total, currency });
    const refund = await financial(
      h,
      o.reference,
      "refunds",
      "success",
      "refund",
      email,
    );
    expect(refund.body).toMatchObject({
      amountMinor: total,
      currency,
      paymentId: pay.body.id,
    });
    await h.restart();
    const m = h.app.get(Mongo),
      clock = h.app.get(Clock),
      claims = new ClaimsRepository(m, clock),
      mailbox = new Mailbox(m, clock);
    const job = await claims.claim();
    await mailbox.deliver(job!.payload);
    await claims.delivered(job!);
    const detail = await http(h)
      .get("/api/orders/" + o.reference)
      .set("X-Customer-Email", email)
      .expect(200);
    expect(detail.body.checkout).toEqual(o.checkout);
    const history = await http(h)
      .get("/api/orders")
      .set("X-Customer-Email", email);
    expect(history.body.orders[0]).toMatchObject({
      totalMinor: total,
      currency,
    });
    const receipt = await h.db
      .collection("mailbox")
      .findOne({ _id: o.reference });
    expect(receipt).toMatchObject({
      recipient: email,
      checkout: o.checkout,
      paymentId: pay.body.id,
    });
    expect(await h.db.collection("mailbox").countDocuments()).toBe(1);
  });
});
