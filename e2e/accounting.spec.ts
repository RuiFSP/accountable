import { expect } from "@playwright/test";

import { monthLabel } from "../frontend/src/lib/charts";
import { formatUsd } from "../frontend/src/lib/money";
import {
  changeOf,
  chartRange,
  currentPeriod,
  formatChange,
  formatMargin,
  periodOf,
  previousPeriod,
} from "../frontend/src/lib/pl";
import { resetSampleData, signIn, test, watchConsole } from "./helpers";

// The profit and loss report itself: the chart's twelve months and the
// statement for a chosen period, every figure read back through the API.

test.beforeAll(() => {
  resetSampleData();
});

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

interface Figures {
  revenue_cents: number;
  expenses: Record<string, number>;
  expenses_cents: number;
  profit_cents: number;
  margin_thousandths: number | null;
}

interface ProfitPayload {
  from: string;
  to: string;
  months: ({ month: string } & Figures)[];
  totals: Figures;
}

interface BookEntry {
  entry_id: number;
  entry_date: string;
  event: string;
  record_kind: string;
  record_id: number;
  debit_cents: number | null;
  credit_cents: number | null;
}

const EXPENSE_ACCOUNTS = [
  "expense_software",
  "expense_contractors",
  "expense_travel",
  "expense_office",
  "expense_marketing",
  "expense_other",
];

async function profit(
  request: import("@playwright/test").APIRequestContext,
  period: { from: string; to: string },
): Promise<ProfitPayload> {
  const response = await request.get(
    `/api/accounting/profit-and-loss?from=${period.from}&to=${period.to}`,
  );
  expect(response.ok()).toBe(true);
  return (await response.json()) as ProfitPayload;
}

async function entries(
  request: import("@playwright/test").APIRequestContext,
  account: string,
  period: { from: string; to: string },
): Promise<BookEntry[]> {
  const response = await request.get(
    `/api/accounting/entries?account=${account}&from=${period.from}&to=${period.to}`,
  );
  expect(response.ok()).toBe(true);
  const reply = (await response.json()) as { entries: BookEntry[] };
  return reply.entries;
}

/** One statement row: its amount cell and its change cell. */
function row(page: import("@playwright/test").Page, figure: string) {
  return page.locator(".pl-statement tbody tr", {
    has: page.getByRole("button", { name: figure, exact: true }),
  });
}

/** What a list of entries adds up to, read the way the page reads it. */
async function dialogTotal(
  dialog: import("@playwright/test").Locator,
): Promise<number> {
  const amounts = await dialog.locator(".pl-entries .num").allInnerTexts();
  return amounts.reduce((total, text) => {
    const negative = text.trim().startsWith("-");
    const digits = text.replace(/[^0-9.]/g, "");
    const [dollars = "0", fraction = ""] = digits.split(".");
    const cents = Number(dollars) * 100 + Number((fraction + "00").slice(0, 2));
    return total + (negative ? -cents : cents);
  }, 0);
}

/** Open a figure's drill-down and wait for its list to land. */
async function openFigure(
  page: import("@playwright/test").Page,
  figure: string,
  count: number,
) {
  await page.getByRole("button", { name: figure, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(count);
  return dialog;
}

test("from the top bar the page opens with the chart's twelve months, each month's figures matching the API", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);

  await page.goto("/");
  await page.getByRole("link", { name: "Accounting" }).click();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await expect(page.getByRole("heading", { name: "Accounting" })).toBeVisible();

  // The chart's own window, read through the API: twelve months of the
  // sample data's figures (criteria 2 and 5).
  const today = new Date();
  const range = chartRange(today);
  const year = await profit(request, range);
  expect(year.months).toHaveLength(12);
  expect(year.months.some((month) => month.revenue_cents > 0)).toBe(true);

  const chart = page.locator(".pl-chart-panel");
  await expect(chart.locator("svg")).toBeVisible();
  const ticks = (
    await chart
      .locator(
        ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value",
      )
      .allTextContents()
  ).map((tick) => tick.trim());
  expect(ticks.map((tick) => tick.trim())).toEqual(
    year.months.map((month) => monthLabel(month.month)),
  );

  // Hover each month: its revenue, expenses and profit are the API's, to
  // the cent.
  await chart.scrollIntoViewIfNeeded();
  const surface = chart.locator(".recharts-surface");
  const box = (await surface.boundingBox())!;
  const plotLeft = 52; // the YAxis' width, where the plot starts
  const column = (box.width - plotLeft - 8) / 12;
  for (const [index, month] of year.months.entries()) {
    await page.mouse.move(
      box.x + plotLeft + (index + 0.5) * column,
      box.y + box.height * 0.6,
    );
    const tooltip = chart.locator(".recharts-default-tooltip");
    await expect(tooltip).toContainText(monthLabel(month.month));
    await expect(tooltip).toContainText(
      `Revenue: ${formatUsd(month.revenue_cents)}`,
    );
    await expect(tooltip).toContainText(
      `Total expenses: ${formatUsd(month.expenses_cents)}`,
    );
    await expect(tooltip).toContainText(
      `Profit: ${formatUsd(month.profit_cents)}`,
    );
  }

  expect(consoleErrors()).toEqual([]);
});

test("the statement opens on the current month, its rows are the books' figures and they add up", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const today = new Date();
  const month = currentPeriod("month", today);

  await page.goto("/accounting/profit-and-loss");
  await expect(
    page.getByRole("heading", { name: `Statement for ${month.label}` }),
  ).toBeVisible();

  const figures = await profit(request, month);
  const totals = figures.totals;
  await expect(row(page, "Revenue").locator("td").first()).toHaveText(
    formatUsd(totals.revenue_cents),
  );
  for (const [category, cents] of Object.entries(totals.expenses)) {
    await expect(row(page, category).locator("td").first()).toHaveText(
      formatUsd(cents),
    );
  }
  await expect(row(page, "Total expenses").locator("td").first()).toHaveText(
    formatUsd(totals.expenses_cents),
  );
  await expect(row(page, "Profit").locator("td").first()).toHaveText(
    formatUsd(totals.profit_cents),
  );
  await expect(row(page, "Profit margin").locator("td").first()).toHaveText(
    formatMargin(totals.margin_thousandths),
  );

  // The rows add up: revenue less total expenses is the profit, and the six
  // categories are the total expenses.
  expect(totals.revenue_cents - totals.expenses_cents).toBe(
    totals.profit_cents,
  );
  expect(
    Object.values(totals.expenses).reduce((sum, value) => sum + value, 0),
  ).toBe(totals.expenses_cents);

  // The "Expenses" label heads its six rows from their left edge, not out at
  // the change column (the ui-check finding on this change).
  const group = page.locator(".pl-statement .pl-group td");
  await expect(group).toHaveText("Expenses");
  expect(await group.evaluate((cell) => getComputedStyle(cell).textAlign)).toBe(
    "left",
  );

  // The one line that says what the figures count.
  await expect(page.getByText(/profit is not the same as cash/)).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

test("the switch and the arrows walk month, quarter and year and back through earlier periods", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const today = new Date();
  const month = currentPeriod("month", today);

  await page.goto("/accounting/profit-and-loss");
  await expect(
    page.getByRole("heading", { name: `Statement for ${month.label}` }),
  ).toBeVisible();

  // Criterion 4: the change against the period before, said the way the
  // statement says it — a percentage for revenue, money for profit.
  const now = await profit(request, month);
  const before = await profit(request, previousPeriod(month));
  await expect(row(page, "Revenue").locator(".pl-change")).toHaveText(
    formatChange(
      changeOf(
        now.totals.revenue_cents,
        before.totals.revenue_cents,
        "percent",
      ),
    ),
  );
  await expect(row(page, "Profit").locator(".pl-change")).toHaveText(
    formatChange(
      changeOf(now.totals.profit_cents, before.totals.profit_cents, "money"),
    ),
  );

  // The quarter the anchor month sits in, and the change from the one
  // before it.
  await page.getByRole("radio", { name: "Quarter" }).click();
  const quarter = periodOf("quarter", month.on);
  await expect(
    page.getByRole("heading", { name: `Statement for ${quarter.label}` }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`/accounting/profit-and-loss\\?kind=quarter&on=${month.on}$`),
  );
  const quarterNow = await profit(request, quarter);
  const quarterBefore = await profit(request, previousPeriod(quarter));
  await expect(row(page, "Revenue").locator(".pl-change")).toHaveText(
    formatChange(
      changeOf(
        quarterNow.totals.revenue_cents,
        quarterBefore.totals.revenue_cents,
        "percent",
      ),
    ),
  );

  // The year, then back to months and back through them.
  await page.getByRole("radio", { name: "Year" }).click();
  const year = periodOf("year", month.on);
  await expect(
    page.getByRole("heading", { name: `Statement for ${year.label}` }),
  ).toBeVisible();
  await expect(row(page, "Profit margin").locator("td").first()).toHaveText(
    formatMargin((await profit(request, year)).totals.margin_thousandths),
  );

  await page.getByRole("radio", { name: "Month" }).click();
  await expect(
    page.getByRole("heading", { name: `Statement for ${month.label}` }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Previous period" }).click();
  const previous = previousPeriod(month);
  await expect(
    page.getByRole("heading", { name: `Statement for ${previous.label}` }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`/accounting/profit-and-loss\\?kind=month&on=${previous.on}$`),
  );
  const previousFigures = await profit(request, previous);
  const beforePrevious = await profit(request, previousPeriod(previous));
  await expect(row(page, "Revenue").locator(".pl-change")).toHaveText(
    formatChange(
      changeOf(
        previousFigures.totals.revenue_cents,
        beforePrevious.totals.revenue_cents,
        "percent",
      ),
    ),
  );

  // Forward again, and the arrow stops at the period holding today.
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(
    page.getByRole("heading", { name: `Statement for ${month.label}` }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next period" }),
  ).toBeDisabled();

  expect(consoleErrors()).toEqual([]);
});

test("clicking a figure lists exactly the entries behind it, linked to their records", async ({
  page,
  request,
}) => {
  // Four drill-downs and a walk out to a record and back.
  test.setTimeout(60_000);
  const consoleErrors = watchConsole(page);
  const today = new Date();
  const month = currentPeriod("month", today);

  await page.goto("/accounting/profit-and-loss");
  await expect(
    page.getByRole("heading", { name: `Statement for ${month.label}` }),
  ).toBeVisible();

  // Criterion 3: a month's revenue is exactly the Revenue account's lines.
  const revenue = await entries(request, "revenue", month);
  expect(revenue.length).toBeGreaterThan(0);
  const revenueDialog = await openFigure(page, "Revenue", revenue.length);
  expect(await dialogTotal(revenueDialog)).toBe(
    (await profit(request, month)).totals.revenue_cents,
  );
  await expect(
    revenueDialog.getByRole("link", { name: "Invoice" }).first(),
  ).toHaveAttribute("href", `/money/invoices/${revenue[0].record_id}`);

  // One category is exactly that account's lines, and its rows are bills.
  const software = await entries(request, "expense_software", month);
  expect(software.length).toBeGreaterThan(0);
  await revenueDialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const softwareDialog = await openFigure(page, "Software", software.length);
  expect(await dialogTotal(softwareDialog)).toBe(
    (await profit(request, month)).totals.expenses.Software,
  );
  await expect(
    softwareDialog.getByRole("link", { name: "Bill" }).first(),
  ).toHaveAttribute("href", "/money/bills");

  // Total expenses is the six accounts together...
  const perAccount = await Promise.all(
    EXPENSE_ACCOUNTS.map((account) => entries(request, account, month)),
  );
  const expenseCount = perAccount.reduce(
    (count, list) => count + list.length,
    0,
  );
  expect(expenseCount).toBeGreaterThan(0);
  await softwareDialog.getByRole("button", { name: "Close" }).click();
  const expensesDialog = await openFigure(page, "Total expenses", expenseCount);
  expect(await dialogTotal(expensesDialog)).toBe(
    (await profit(request, month)).totals.expenses_cents,
  );
  // The foot names the figure it totals once: never "Total Total expenses".
  const foot = expensesDialog.locator(".pl-entries-total");
  await expect(foot).toContainText("Total expenses");
  await expect(foot).not.toContainText("Total Total");

  // ...and profit is those plus revenue's.
  await expensesDialog.getByRole("button", { name: "Close" }).click();
  const profitDialog = await openFigure(
    page,
    "Profit",
    revenue.length + expenseCount,
  );
  expect(await dialogTotal(profitDialog)).toBe(
    (await profit(request, month)).totals.profit_cents,
  );

  // Each row's link opens its invoice page or the Bills tab.
  await profitDialog.getByRole("link", { name: "Invoice" }).first().click();
  await expect(page).toHaveURL(/\/money\/invoices\/\d+$/);
  await page.goto("/accounting/profit-and-loss");
  await expect(row(page, "Revenue")).toBeVisible();
  const bills = await openFigure(page, "Software", software.length);
  await bills.getByRole("link", { name: "Bill" }).first().click();
  await expect(page).toHaveURL(/\/money\/bills$/);

  expect(consoleErrors()).toEqual([]);
});

test("back and refresh keep the chosen period", async ({ page }) => {
  const consoleErrors = watchConsole(page);

  await page.goto("/accounting/profit-and-loss");
  await page.getByRole("radio", { name: "Quarter" }).click();
  const heading = page.getByRole("heading", { name: /Statement for / });
  await expect(
    page.getByRole("heading", { name: /^Statement for Q/ }),
  ).toBeVisible();
  const chosen = await heading.innerText();
  expect(chosen).toContain("Q");

  await page.reload();
  await expect(heading).toHaveText(chosen);

  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(heading).not.toHaveText(chosen);

  await page.goBack();
  await expect(heading).toHaveText(chosen);

  expect(consoleErrors()).toEqual([]);
});

test("click through the three pages still to come, each saying what it will show", async ({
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
