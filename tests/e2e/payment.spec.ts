import { test, expect, selectAlex, noOverflow } from "./fixtures";
test("US2 direct detail, decline, retry and expired actions", async ({
  page,
  harness,
}) => {
  const http = await import("@playwright/test");
  const context = await http.request.newContext({
    baseURL: `http://127.0.0.1:${harness.app.getHttpServer().address().port}`,
    extraHTTPHeaders: { "X-Customer-Email": "alex@example.test" },
  });
  const basket = { items: [{ productId: "chair", quantity: 1 }] };
  const r = await (
    await context.post("/api/order-reviews", { data: basket })
  ).json();
  const o = await (
    await context.post("/api/orders", {
      headers: { "Idempotency-Key": "direct" },
      data: { ...basket, reviewToken: r.reviewToken },
    })
  ).json();
  await selectAlex(page);
  await page.goto("/orders/" + o.reference);
  await expect(page.getByText(o.expiresAt, { exact: false })).toBeVisible();
  await page
    .getByRole("button", { name: "Simulate declined payment", exact: true })
    .click();
  await expect(page.getByText("Payment attempt: declined")).toBeVisible();
  await page
    .getByRole("button", { name: "Simulate successful payment", exact: true })
    .click();
  await expect(page.getByText("Paid £23.99", { exact: true })).toBeVisible();
  await noOverflow(page);
  const review = await (
    await context.post("/api/order-reviews", { data: basket })
  ).json();
  const expired = await (
    await context.post("/api/orders", {
      headers: { "Idempotency-Key": "expire" },
      data: { ...basket, reviewToken: review.reviewToken },
    })
  ).json();
  harness.clock.advance(600000);
  await page.goto("/orders/" + expired.reference);
  await expect(page.getByText("Payment status: expired")).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Simulate successful payment",
      exact: true,
    }),
  ).toHaveCount(0);
  await context.dispose();
});
