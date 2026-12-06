import { test, expect, selectAlex, noOverflow } from "./fixtures";
test("V11 complete Orders journey with readable amounts and no horizontal scrolling", async ({
  page,
}, testInfo) => {
  await selectAlex(page);
  await noOverflow(page);
  await page.getByLabel("Quantity for Oak chair").fill("1");
  await page.getByLabel("Quantity for Pocket radio").fill("1");
  await page
    .getByRole("link", { name: "Checkout", exact: true })
    .first()
    .click();
  await page.getByLabel("Quantity for Oak chair").fill("2");
  await noOverflow(page);
  await page.getByLabel("Coupon code").fill("WRONG");
  await page.getByRole("button", { name: "Review order", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await noOverflow(page);
  await page.getByLabel("Coupon code").fill("FURN10");
  await page.getByRole("button", { name: "Review order", exact: true }).click();
  await expect(page.getByText("VAT rate 20%", { exact: false })).toBeVisible();
  const totals = page.locator("dl.totals");
  await expect(totals).toContainText("Discount£4.00");
  await expect(totals).toContainText("VAT (20%)£9.20");
  await noOverflow(page);
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Order detail" }),
  ).toBeVisible();
  await noOverflow(page);
  await page
    .getByRole("button", { name: "Simulate declined payment", exact: true })
    .click();
  await expect(page.getByText("Payment attempt: declined")).toBeVisible();
  await noOverflow(page);
  await page
    .getByRole("button", { name: "Simulate successful payment", exact: true })
    .click();
  await expect(page.getByText("Paid £55.18", { exact: true })).toBeVisible();
  await noOverflow(page);
  await page
    .getByRole("link", { name: "Order history", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Order history", exact: true }),
  ).toBeVisible();
  await noOverflow(page);
  await page.getByRole("link", { name: /View order / }).click();
  await page
    .getByRole("button", { name: "Refund full amount", exact: true })
    .click();
  await expect(page.getByText("Paid £55.18", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Refunded £55.18", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Payment status: refunded")).toBeVisible();
  await noOverflow(page);
  await expect(
    page.getByRole("button", { name: "Refund full amount", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: `evidence/refunded-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
