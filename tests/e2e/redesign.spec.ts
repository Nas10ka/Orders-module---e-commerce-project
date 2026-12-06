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

test("Out-of-stock controls are disabled while backorderable items remain selectable", async ({
  page,
  harness,
}) => {
  await page.goto("/");
  await expect(
    page.getByText("Backorder available", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Quantity for Wall shelf").fill("3");
  await expect(
    page.getByText("1 in stock · 2 backordered", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Quantity for Wall shelf").fill("0");

  await page
    .getByRole("button", { name: "Increase Desk lamp", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Desk lamp")).toHaveValue("1");
  await expect(
    page.getByRole("button", { name: "Increase Desk lamp", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Decrease Desk lamp", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Decrease Desk lamp", exact: true })
    .click();
  await expect(page.getByLabel("Quantity for Desk lamp")).toHaveValue("0");

  await harness.db
    .collection("products")
    .updateOne({ _id: "lamp" as never }, { $set: { inStock: 0 } });
  await harness.db
    .collection("products")
    .updateOne({ _id: "shelf" as never }, { $set: { inStock: 0 } });

  await page.reload();
  await expect(page.getByText("Out of stock", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Decrease Desk lamp", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Increase Desk lamp", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Quantity for Desk lamp")).toBeDisabled();

  await expect(
    page.getByText("Backorder available", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Increase Wall shelf", exact: true }),
  ).toBeEnabled();

  await page
    .getByRole("link", { name: "Checkout", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Review order", exact: true }),
  ).toBeDisabled();
  await noOverflow(page);
});

test("Catalogue hides items missing a price in the selected customer's currency", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "GBP-only keepsake", exact: true }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "alex@example.test", exact: true })
    .click();
  await expect(page.getByText("GB · GBP", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "GBP-only keepsake", exact: true }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "cara@example.test", exact: true })
    .click();
  await expect(page.getByText("IE · EUR", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Oak chair", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "GBP-only keepsake", exact: true }),
  ).toHaveCount(0);
  await noOverflow(page);
});

test("Confirmation email status and simulated mailbox show delivered receipts without cross-customer leakage", async ({
  page,
  harness,
}, testInfo) => {
  const { ClaimsRepository } =
    require("../../.test-build/apps/api/src/confirmations/claims.repository.js") as {
      ClaimsRepository: new (
        mongo: typeof harness.mongo,
        clock: typeof harness.clock,
      ) => {
        claim: () => Promise<{ payload: unknown } | null>;
        delivered: (job: unknown) => Promise<boolean>;
      };
    };
  const { Mailbox } =
    require("../../.test-build/apps/api/src/confirmations/mailbox.js") as {
      Mailbox: new (
        mongo: typeof harness.mongo,
        clock: typeof harness.clock,
      ) => {
        deliver: (payload: unknown) => Promise<void>;
      };
    };

  await selectAlex(page);
  await fillWorked(page);
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await page
    .getByRole("button", { name: "Simulate successful payment", exact: true })
    .click();
  await expect(page.getByText("Paid £55.18", { exact: true })).toBeVisible();

  const card = page.getByRole("article", { name: "Confirmation email" });
  await expect(card).toBeVisible();
  await expect(card.getByText("pending", { exact: true })).toBeVisible();
  await expect(card).toContainText("alex@example.test");
  await noOverflow(page);

  const claims = new ClaimsRepository(harness.mongo, harness.clock);
  const mailbox = new Mailbox(harness.mongo, harness.clock);
  const job = await claims.claim();
  expect(job).not.toBeNull();
  await mailbox.deliver(job!.payload);
  expect(await claims.delivered(job!)).toBe(true);

  await expect(card.getByText("delivered", { exact: true })).toBeVisible({
    timeout: 6000,
  });
  await card
    .getByRole("link", { name: "View receipt in mailbox", exact: true })
    .click();

  await expect(
    page.getByRole("heading", { name: "Simulated mailbox", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("alex@example.test").first()).toBeVisible();
  await expect(page.locator("dl.totals")).toContainText("Discount£4.00");
  await expect(page.locator("dl.totals")).toContainText("VAT (20%)£9.20");
  await expect(page.locator("dl.totals")).toContainText("£55.18");
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `evidence/mailbox-${testInfo.project.name}.png`,
    fullPage: true,
  });

  await page
    .getByRole("button", { name: "empty@example.test", exact: true })
    .click();
  await expect(
    page.getByText("No confirmation emails yet.", { exact: true }),
  ).toBeVisible();
  await noOverflow(page);
});
