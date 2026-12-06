import { test, expect, selectAlex, fillWorked, noOverflow } from "./fixtures";

test("Sandbox customer shortcuts and quantity steppers preserve basket navigation", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "alex@example.test", exact: true })
    .click();
  await expect(page.getByText("GB · GBP", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Increase Oak chair", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Oak chair")).toHaveValue("1");
  await page
    .getByRole("button", { name: "Decrease Oak chair", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Oak chair")).toHaveValue("0");
  await expect(
    page.getByRole("button", { name: "Decrease Oak chair", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Quantity for Oak chair").fill("2");
  await expect(
    page.getByText("2 items in basket", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Checkout", exact: true }).first(),
  ).not.toHaveAttribute("aria-current");
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `evidence/catalogue-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Checkout", exact: true })
    .first()
    .click();
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "Checkout", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("button", { name: "Increase Oak chair", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Oak chair")).toHaveValue("3");
  await noOverflow(page);
  await page
    .getByRole("button", { name: "empty@example.test", exact: true })
    .click();
  await expect(page.getByLabel("Sample customer email")).toHaveValue(
    "empty@example.test",
  );
  await expect(page.getByLabel("Quantity for Oak chair")).toHaveCount(0);
  await page.getByRole("link", { name: "Order history", exact: true }).click();
  await expect(page.getByText("No orders yet.", { exact: true })).toBeVisible();
  await noOverflow(page);
});

test("Review stays split on desktop and payment countdown becomes urgent below two minutes", async ({
  page,
  harness,
}, testInfo) => {
  await page.clock.install();
  await selectAlex(page);
  await fillWorked(page);
  const basket = await page
    .getByRole("region", { name: "Edit basket" })
    .boundingBox();
  const summary = await page.locator(".review-panel").boundingBox();
  expect(basket).not.toBeNull();
  expect(summary).not.toBeNull();
  if (testInfo.project.name === "desktop-1280")
    expect(summary!.x).toBeGreaterThan(basket!.x + basket!.width);
  else expect(summary!.y).toBeGreaterThan(basket!.y);
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `evidence/checkout-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  const timer = page.getByRole("timer");
  await expect(timer).toBeVisible();
  const before = await timer.textContent();
  await page.clock.runFor(1000);
  await expect(timer).not.toHaveText(before!);
  harness.clock.advance(482000);
  await page.clock.fastForward(482000);
  await expect(page.locator(".deadline")).toHaveClass(/urgent/);
  await expect(page.locator(".deadline time")).toContainText(/T.*Z/);
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `evidence/awaiting-payment-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
