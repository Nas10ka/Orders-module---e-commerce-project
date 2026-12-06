import { test as base, expect, Page } from "@playwright/test";
import type { Harness as HarnessType } from "../../apps/api/test/support/replica-set";
const { Harness } =
  require("../../.test-build/apps/api/test/support/replica-set.js") as {
    Harness: new () => HarnessType;
  };
type Harness = HarnessType;
export const test = base.extend<{ harness: Harness }>({
  harness: async ({}, use) => {
    const h = await new Harness().start();
    h.clock.time = Date.now();
    await h.app.listen(0, "0.0.0.0");
    try {
      await use(h);
    } finally {
      await h.close();
    }
  },
  page: async ({ page, harness }, use) => {
    page.on("pageerror", (error) =>
      console.error("Browser error:", error.message),
    );
    page.on("console", (message) => {
      if (message.type() === "error")
        console.error("Browser console:", message.text());
    });
    const port = harness.app.getHttpServer().address().port;
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith("/api/")) {
        await route.fallback();
        return;
      }
      url.host = `127.0.0.1:${port}`;
      const response = await route.fetch({ url: url.toString() });
      await route.fulfill({ response });
    });
    try {
      await use(page);
    } finally {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      if (!page.isClosed()) await page.close();
    }
  },
});
export { expect };
export async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}
export async function selectAlex(page: Page) {
  await page.goto("/");
  await page.getByLabel("Sample customer email").fill("alex@example.test");
  await page
    .getByRole("button", { name: "Select customer", exact: true })
    .click();
  await expect(page.getByText("GB · GBP")).toBeVisible();
}
export async function fillWorked(page: Page) {
  await page.getByLabel("Quantity for Oak chair").fill("2");
  await page.getByLabel("Quantity for Pocket radio").fill("1");
  await page
    .getByRole("link", { name: "Checkout", exact: true })
    .first()
    .click();
  await page.getByLabel("Coupon code").fill("FURN10");
  await page.getByRole("button", { name: "Review order", exact: true }).click();
}
