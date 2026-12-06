const assert = require("node:assert/strict");
const fs = require("node:fs");
const { randomUUID, createHash } = require("node:crypto");
const { MongoClient } = require("mongodb");
const file = "evidence/local-walkthrough.json";
async function main() {
  const phase = process.argv[2];
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const state = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : {};
  const email = "alex@example.test";
  const call = async (path, body, key) => {
    const response = await fetch("http://api:3000/api" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "X-Customer-Email": email,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json();
    assert(response.ok, JSON.stringify(result));
    return result;
  };
  const snapshot = async () => {
    const collections = {};
    for (const name of [
      "customers",
      "products",
      "orders",
      "attempts",
      "confirmations",
      "mailbox",
    ])
      collections[name] = await db
        .collection(name)
        .find()
        .sort({ _id: 1 })
        .toArray();
    return createHash("sha256")
      .update(JSON.stringify(collections))
      .digest("hex");
  };
  try {
    if (phase === "prepare") {
      const basket = {
        items: [
          { productId: "chair", quantity: 2 },
          { productId: "radio", quantity: 1 },
        ],
        couponCode: "FURN10",
      };
      state.review = await call("/order-reviews", basket);
      assert.equal(state.review.checkout.totalMinor, 5518);
      state.input = { ...basket, reviewToken: state.review.reviewToken };
      state.creationKey = randomUUID();
      state.order = await call("/orders", state.input, state.creationKey);
      assert.equal(
        Date.parse(state.order.expiresAt) - Date.parse(state.order.createdAt),
        600000,
      );
      state.seedDigest = await snapshot();
      state.startedAt = new Date().toISOString();
    } else if (phase === "verify-init") {
      assert.equal(await snapshot(), state.seedDigest);
      state.insertOnlyVerified = true;
    } else if (phase === "pay-paused") {
      state.payment = await call(
        `/orders/${state.order.reference}/payments`,
        { simulate: "success" },
        randomUUID(),
      );
      assert.equal(state.payment.amountMinor, 5518);
      assert.equal(
        await db
          .collection("mailbox")
          .countDocuments({ _id: state.order.reference }),
        0,
      );
      assert.equal(
        await db
          .collection("confirmations")
          .countDocuments({ _id: state.order.reference }),
        1,
      );
      state.refundKey = randomUUID();
      const body = { simulate: "success" };
      // Deliberately discard the successful response before replaying its exact intent.
      await call(
        `/orders/${state.order.reference}/refunds`,
        body,
        state.refundKey,
      );
      state.refund = await call(
        `/orders/${state.order.reference}/refunds`,
        body,
        state.refundKey,
      );
      assert.equal(state.refund.paymentId, state.payment.id);
      assert.equal(state.refund.amountMinor, 5518);
      state.seedDigest = await snapshot();
    } else if (phase === "mark-recovery") {
      state.recoveryStartedAt = Date.now();
    } else if (phase === "verify-delivery") {
      let receipt;
      const start = Date.now();
      while (
        !(receipt = await db
          .collection("mailbox")
          .findOne({ _id: state.order.reference }))
      ) {
        assert(Date.now() - start < 60000);
        await new Promise((r) => setTimeout(r, 100));
      }
      state.deliveryRecoveryMs =
        receipt.deliveredAt.getTime() - state.recoveryStartedAt;
      assert(
        state.deliveryRecoveryMs >= 0 && state.deliveryRecoveryMs <= 60000,
      );
      assert.deepEqual(receipt.checkout, state.review.checkout);
      assert.equal(receipt.recipient, email);
      assert.equal(receipt.paymentId, state.payment.id);
      assert.equal(
        await db
          .collection("mailbox")
          .countDocuments({ _id: state.order.reference }),
        1,
      );
      const detail = await call("/orders/" + state.order.reference);
      assert.equal(detail.orderStatus, "refunded");
      assert.deepEqual(detail.checkout, state.review.checkout);
      assert.deepEqual(
        await call("/orders", state.input, state.creationKey),
        state.order,
      );
      state.receipt = receipt;
      state.completedAt = new Date().toISOString();
    } else throw new Error("Unknown phase");
    fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
    console.log(
      JSON.stringify({
        phase,
        reference: state.order?.reference,
        insertOnlyVerified: state.insertOnlyVerified,
        deliveryRecoveryMs: state.deliveryRecoveryMs,
        passed: true,
      }),
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
