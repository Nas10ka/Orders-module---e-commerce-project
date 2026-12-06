import { test, expect, selectAlex, fillWorked, noOverflow } from "./fixtures";
test("US3 scoped history, failed refund retry and empty state", async ({
  page,
  harness,
}) => {
  await selectAlex(page);
  await fillWorked(page);
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await page
    .getByRole("button", { name: "Simulate successful payment", exact: true })
    .click();
  await expect(page.getByText("Paid £55.18", { exact: true })).toBeVisible();
  await page
    .getByRole("link", { name: "Order history", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Order history", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /View order / }).click();
  await page
    .getByRole("button", { name: "Simulate failed refund", exact: true })
    .click();
  await expect(page.getByText("Refund attempt: failed")).toBeVisible();
  await page
    .getByRole("button", { name: "Refund full amount", exact: true })
    .click();
  await expect(
    page.getByText("Refunded £55.18", { exact: true }),
  ).toBeVisible();
  await noOverflow(page);
  // Hold an old owner's history reply until a new identity is selected.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let delayed = false;
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "GET" || delayed) {
      await route.fallback();
      return;
    }
    delayed = true;
    const port = harness.app.getHttpServer().address().port;
    const response = await route.fetch({
      url: `http://127.0.0.1:${port}/api/orders`,
    });
    await held;
    await route.fulfill({ response });
  });
  await page
    .getByRole("link", { name: "Order history", exact: true })
    .first()
    .click();
  await expect.poll(() => delayed).toBe(true);
  await page.getByLabel("Sample customer email").fill("empty@example.test");
  await page
    .getByRole("button", { name: "Select customer", exact: true })
    .click();
  release();
  await expect(page.getByText("No orders yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: /View order / })).toHaveCount(0);
  await page
    .getByRole("link", { name: "Browse catalogue", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Find something good." }),
  ).toBeVisible();
});
