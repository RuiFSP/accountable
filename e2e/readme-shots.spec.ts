import { expect, type Page } from "@playwright/test";

import { chooseTheme, resetSampleData, signIn, test } from "./helpers";

// The README's showcase images (assets/), refreshed by the suite the way
// docs/changes/dark-mode/'s captures are: the sample data reset, the pages
// settled, a fixed laptop viewport, so the PNGs change only when the visuals
// do. The dashboard and the pipeline in both modes, and the quote's document.

const OUT = "assets";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeAll(() => {
  resetSampleData();
});

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

/** Fonts loaded and the dashboard's chart animations finished. */
async function settleDashboard(page: Page): Promise<void> {
  await page.locator(".kpi-grid .kpi").first().waitFor();
  for (const heading of ["Revenue won per month", "Deals won per month"]) {
    await expect(
      page.locator(".panel").filter({ hasText: heading }).locator("svg"),
    ).toBeVisible();
  }
  await expect(
    page
      .locator(".money-block")
      .filter({ hasText: "Payments received" })
      .locator("svg"),
  ).toBeVisible();
  await expect(
    page.locator(".recharts-cartesian-axis-tick-value").first(),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Recharts' area animation runs 1.5s; catch it at its final frame.
  await page.waitForTimeout(2000);
}

test("the README's showcase images", async ({ page }) => {
  await page.goto("/");
  await settleDashboard(page);
  await page.screenshot({
    path: `${OUT}/dashboard-light.png`,
    fullPage: true,
  });

  await chooseTheme(page, "Dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: `${OUT}/dashboard-dark.png`, fullPage: true });

  await page.goto("/pipeline");
  await expect(page.locator(".deal-card").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: `${OUT}/pipeline-dark.png` });

  await chooseTheme(page, "Light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({ path: `${OUT}/pipeline-light.png` });

  await page.goto("/money/quotes/11");
  await expect(page.locator(".quote-document-title")).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: `${OUT}/quote.png`, fullPage: true });
});
