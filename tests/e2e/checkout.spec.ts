import { test, expect, selectAlex, noOverflow } from "./fixtures";
test("US1 checkout corrections, both editors, reconfirmation and lost placement reply", async ({
  page,
  harness,
}) => {
  await page.goto("/");
  await page.getByLabel("Quantity for Oak chair").fill("1");
  await page.getByLabel("Sample customer email").fill("invalid");
  await page
    .getByRole("button", { name: "Select customer", exact: true })
    .click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("Sample customer email").fill("unknown@example.test");
  await page
    .getByRole("button", { name: "Select customer", exact: true })
    .click();
  await expect(page.getByRole("alert").first()).toContainText(
    "Sample customer not found",
  );
  await page.getByLabel("Sample customer email").fill("alex@example.test");
  await page
    .getByRole("button", { name: "Select customer", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Oak chair")).toHaveValue("1");
  await page
    .getByRole("link", { name: "Checkout", exact: true })
    .first()
    .click();
  await page.getByLabel("Quantity for Oak chair").fill("2");
  await page.getByLabel("Coupon code").fill("WRONG");
  await page.getByRole("button", { name: "Review order", exact: true }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await noOverflow(page);
  await page.getByLabel("Coupon code").fill("FURN10");
  await page.getByRole("button", { name: "Review order", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Place order", exact: true }),
  ).toBeVisible();
  await harness.db
    .collection("products")
    .updateOne(
      { _id: "chair" as never },
      { $set: { "priceList.gbpMinor": 2100 } },
    );
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Review changed");
  expect(await harness.db.collection("orders").countDocuments()).toBe(0);
  // Abort only the committed response. The second click must retain the placement body and key.
  let lost = false;
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "POST" || lost) {
      await route.fallback();
      return;
    }
    lost = true;
    const port = harness.app.getHttpServer().address().port;
    await route.fetch({ url: `http://127.0.0.1:${port}/api/orders` });
    await route.abort();
  });
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Retry");
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Order detail" }),
  ).toBeVisible();
  expect(await harness.db.collection("orders").countDocuments()).toBe(1);
  await noOverflow(page);
});
