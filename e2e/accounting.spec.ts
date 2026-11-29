import { expect } from "@playwright/test";

import { signIn, test, watchConsole } from "./helpers";

// The four report pages are placeholders that say plainly what they will
// show, so this walk needs no sample data — only the section, its tabs and
// the addresses they keep.

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test("from the top bar open Accounting and land on profit and loss", async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);

  await page.goto("/");
  await page.getByRole("link", { name: "Accounting" }).click();

  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await expect(page.getByRole("heading", { name: "Accounting" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Profit and loss" }),
  ).toBeVisible();
  await expect(
    page.getByText("Coming soon: the revenue and the expenses over a period"),
  ).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

test("click through the four pages, each saying what it will show", async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await page.goto("/accounting/profit-and-loss");

  const pages = [
    {
      path: "balance-sheet",
      label: "Balance sheet",
      line: "what the business owns and what it owes on a chosen day",
    },
    {
      path: "journal",
      label: "Journal",
      line: "every entry in date order, its debits and credits",
    },
    {
      path: "aged-balances",
      label: "Aged balances",
      line: "what customers owe the business and what the business owes",
    },
  ] as const;
  for (const report of pages) {
    await page.getByRole("link", { name: report.label }).click();
    await expect(page).toHaveURL(new RegExp(`/accounting/${report.path}$`));
    await expect(
      page.getByRole("heading", { name: report.label }),
    ).toBeVisible();
    await expect(page.getByText(`Coming soon: ${report.line}`)).toBeVisible();
  }

  expect(consoleErrors()).toEqual([]);
});

test("back and refresh keep the page the URL names", async ({ page }) => {
  const consoleErrors = watchConsole(page);

  await page.goto("/accounting/profit-and-loss");
  await page.getByRole("link", { name: "Journal" }).click();
  await expect(page).toHaveURL(/\/accounting\/journal$/);

  await page.reload();
  await expect(page).toHaveURL(/\/accounting\/journal$/);
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await expect(
    page.getByRole("heading", { name: "Profit and loss" }),
  ).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});
