import { expect, type APIRequestContext } from "@playwright/test";

import {
  isoDaysFromNow,
  resetSampleData,
  signIn,
  test,
  watchConsole,
} from "./helpers";

// The Journal, the ledgers and the panels over the sample data: what the
// section says it will show, and what the books actually hold behind it.

test.beforeAll(() => {
  resetSampleData();
});

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

/** The shared date style: Jun 4, 2026. */
function displayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Money the way the accounting pages show it: two decimals, always. */
function usdCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

interface Entry {
  entry_id: number;
  entry_date: string;
  record_path: string | null;
}

async function entries(
  request: APIRequestContext,
  params: Record<string, string> = {},
): Promise<{ entries: Entry[]; has_more: boolean }> {
  const query = new URLSearchParams(params).toString();
  const response = await request.get(
    `/api/accounting/entries${query ? `?${query}` : ""}`,
  );
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as { entries: Entry[]; has_more: boolean };
}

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

test("the three pages left still say what they will show, and Journal does not", async ({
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

  // The Journal is built, so it says nothing of what is coming.
  await page.getByRole("link", { name: "Journal" }).click();
  await expect(page).toHaveURL(/\/accounting\/journal$/);
  await expect(page.getByText(/^Coming soon:/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();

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

test("the Journal lists the sample's entries newest first, fifty at a time", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const firstPage = await entries(request);
  expect(firstPage.entries).toHaveLength(50);
  expect(firstPage.has_more).toBe(true);

  await page.goto("/accounting/journal");

  const rows = page.locator(".entry");
  await expect(rows).toHaveCount(50);
  await expect(rows.first().locator("thead th")).toHaveText([
    "Account",
    "Debit",
    "Credit",
  ]);
  // The dates run down the page newest first, the way the reply sent them.
  const dates = await page.locator(".entry .entry-date").allInnerTexts();
  expect(dates.slice(0, 3)).toEqual(
    firstPage.entries.slice(0, 3).map((entry) => displayDate(entry.entry_date)),
  );

  // Debit and credit in their own columns, the two totals equal at the foot.
  const firstCells = await rows.first().locator("tbody td.num").allInnerTexts();
  expect(firstCells.length).toBeGreaterThan(0);
  const totals = await rows.first().locator("tfoot td").allInnerTexts();
  expect(totals).toHaveLength(2);
  expect(totals[0]).toBe(totals[1]);

  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(100);

  expect(consoleErrors()).toEqual([]);
});

test("the account, the dates and the search each narrow the Journal", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await page.goto("/accounting/journal");

  // The account: the entries that touch it, whole with every line of them.
  const receivable = await entries(request, { account: "receivable" });
  expect(receivable.entries.length).toBeGreaterThan(0);
  await page.getByLabel("Account").selectOption("receivable");
  await expect(page.locator(".entry")).toHaveCount(receivable.entries.length);
  await expect(page.locator(".entry", { hasText: "Receivable" })).toHaveCount(
    receivable.entries.length,
  );

  // The dates: this month of the sample, which is not all of it.
  await page.getByLabel("Account").selectOption("");
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const today = isoDaysFromNow(0);
  const thisMonth = await entries(request, { from: monthStart, to: today });
  const everyEntry = await entries(request, { limit: "200" });
  expect(thisMonth.entries.length).toBeGreaterThan(0);
  expect(thisMonth.entries.length).toBeLessThan(everyEntry.entries.length);
  await page.getByLabel("From").fill(monthStart);
  await page.getByLabel("To").fill(today);
  await expect(page.locator(".entry")).toHaveCount(thisMonth.entries.length);

  // The search: the description or the document number, ignoring case.
  await page.getByLabel("From").fill("");
  await page.getByLabel("To").fill("");
  const invoices = await entries(request, { q: "inv-" });
  expect(invoices.entries.length).toBeGreaterThan(0);
  await page.getByLabel("Search entries").fill("inv-");
  await expect(page.locator(".entry")).toHaveCount(invoices.entries.length);

  await page.getByLabel("Search entries").fill("nothing-like-this");
  await expect(page.getByText("No entries match.")).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

test("an entry's link opens the invoice or the bill behind it", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await page.goto("/accounting/journal");

  const invoiceLink = page
    .locator('.entry-record[href^="/money/invoices"]')
    .first();
  const invoicePath = (await invoiceLink.getAttribute("href")) ?? "";
  await invoiceLink.click();
  await expect(page).toHaveURL(new RegExp(`${invoicePath}$`));
  const invoice = (await (
    await request.get(invoicePath.replace("/money/", "/api/"))
  ).json()) as { number: string | null };
  await expect(page.locator(".page-title h2")).toHaveText(
    invoice.number ?? "Draft invoice",
  );
  // The record's own page carries the panel of exactly its entries.
  await expect(
    page.locator("section.panel", {
      has: page.getByRole("heading", { name: "Accounting" }),
    }),
  ).toBeVisible();

  await page.goBack();
  const billLink = page.locator('.entry-record[href^="/money/bills"]').first();
  const billPath = (await billLink.getAttribute("href")) ?? "";
  await billLink.click();
  await expect(page).toHaveURL(new RegExp(`${billPath}$`));
  const bill = (await (
    await request.get(billPath.replace("/money/", "/api/"))
  ).json()) as { bill_number: string };
  await expect(page.locator(".page-title h2")).toHaveText(bill.bill_number);
  await expect(
    page.locator("section.panel", {
      has: page.getByRole("heading", { name: "Accounting" }),
    }),
  ).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

test("an account opens its ledger, whose last line is its balance", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await page.goto("/accounting/journal");

  await page.locator("a[href='/accounting/ledger/cash']").first().click();
  await expect(page).toHaveURL(/\/accounting\/ledger\/cash$/);
  await expect(
    page.getByRole("heading", { name: "Cash ledger" }),
  ).toBeVisible();
  // The section's tabs stay, with none of them marked (accounting spec).
  await expect(page.locator(".tabs a.active")).toHaveCount(0);
  await expect(page.locator(".chart-box svg")).toBeVisible();

  // The last month's label sits centred on its tick, half of it past the
  // plot: it must stay inside the chart rather than be cut by its edge.
  const axis = await page.evaluate(() => {
    const svg = document.querySelector(".chart-box svg");
    const labels = Array.from(svg?.querySelectorAll("text") ?? []).filter(
      (label) => {
        let node: Element | null = label.parentElement;
        while (node) {
          if ((node.getAttribute("class") ?? "").includes("xAxis")) {
            return true;
          }
          node = node.parentElement;
        }
        return false;
      },
    );
    const last = labels[labels.length - 1];
    if (!svg || !last) {
      return null;
    }
    return {
      labelRight: last.getBoundingClientRect().right,
      svgRight: svg.getBoundingClientRect().right,
    };
  });
  expect(axis, "the chart draws its month labels").not.toBeNull();
  expect(axis!.labelRight).toBeLessThanOrEqual(axis!.svgRight);

  // Every line on the account, oldest first, Load more to the end of them.
  const all = await entries(request, {
    account: "cash",
    order: "old",
    limit: "200",
  });
  const rows = page.locator(".ledger-lines tbody tr");
  if (all.entries.length > 50) {
    await expect(page.getByRole("button", { name: "Load more" })).toBeVisible();
    await page.getByRole("button", { name: "Load more" }).click();
  }
  await expect(rows).toHaveCount(all.entries.length);
  const dates = await page
    .locator(".ledger-lines tbody td:first-child")
    .allInnerTexts();
  expect(dates).toEqual(
    all.entries.map((entry) => displayDate(entry.entry_date)),
  );

  // The page's last line is the account's balance in the books, read back
  // against the balance route on that line's own day.
  const last = all.entries[all.entries.length - 1];
  const balance = await request.get(
    `/api/accounting/balance?account=cash&on=${last.entry_date}`,
  );
  expect(balance.ok(), await balance.text()).toBe(true);
  const figure = (await balance.json()) as { balance_cents: number };
  await expect(rows.last().locator("td").last()).toHaveText(
    usdCents(figure.balance_cents),
  );

  expect(consoleErrors()).toEqual([]);
});
