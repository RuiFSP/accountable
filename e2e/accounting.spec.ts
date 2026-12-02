import { expect, type APIRequestContext } from "@playwright/test";

import { balanceStops, figureLabel } from "../frontend/src/lib/balance";
import type { BalanceFigure } from "../frontend/src/api/accounting";
import { monthLabel } from "../frontend/src/lib/charts";
import { formatDate } from "../frontend/src/lib/dates";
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
import {
  isoDaysFromNow,
  resetSampleData,
  signIn,
  test,
  watchConsole,
} from "./helpers";

// The accounting section over the sample data: the profit and loss report —
// the chart's twelve months and the statement for a chosen period — the
// Journal, the ledgers and the panels, every figure read back through the API.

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

/** One whole entry as the entries route answers with it: a figure's list is
 * the lines these put on its account. */
interface WholeEntry {
  entry_id: number;
  entry_date: string;
  event: string;
  record_kind: string;
  record_id: number;
  lines: {
    account: string;
    debit_cents: number | null;
    credit_cents: number | null;
  }[];
}

/** One account's lines in a period, oldest first the way the page lists
 * them: the route answers with whole entries and pages them, so every page
 * is read and only this account's own line of each entry is kept. A period
 * with no `from` runs from the books' first entry (accounting decision 27). */
async function figureEntries(
  request: import("@playwright/test").APIRequestContext,
  account: string,
  period: { from?: string; to: string },
): Promise<BookEntry[]> {
  const rows: BookEntry[] = [];
  let offset = 0;
  let hasMore = true;
  while (hasMore) {
    const params = new URLSearchParams({
      account,
      to: period.to,
      limit: "200",
      offset: String(offset),
    });
    if (period.from) {
      params.set("from", period.from);
    }
    const response = await request.get(
      `/api/accounting/entries?${params.toString()}`,
    );
    expect(response.ok(), await response.text()).toBe(true);
    const reply = (await response.json()) as {
      entries: WholeEntry[];
      has_more: boolean;
    };
    for (const entry of reply.entries) {
      const line = entry.lines.find(
        (candidate) => candidate.account === account,
      );
      if (line !== undefined) {
        rows.push({
          entry_id: entry.entry_id,
          entry_date: entry.entry_date,
          event: entry.event,
          record_kind: entry.record_kind,
          record_id: entry.record_id,
          debit_cents: line.debit_cents,
          credit_cents: line.credit_cents,
        });
      }
    }
    offset += reply.entries.length;
    hasMore = reply.has_more && reply.entries.length > 0;
  }
  return rows.sort(
    (a, b) =>
      a.entry_date.localeCompare(b.entry_date) || a.entry_id - b.entry_id,
  );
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
  const revenue = await figureEntries(request, "revenue", month);
  expect(revenue.length).toBeGreaterThan(0);
  const revenueDialog = await openFigure(page, "Revenue", revenue.length);
  expect(await dialogTotal(revenueDialog)).toBe(
    (await profit(request, month)).totals.revenue_cents,
  );
  await expect(
    revenueDialog.getByRole("link", { name: "Invoice" }).first(),
  ).toHaveAttribute("href", `/money/invoices/${revenue[0].record_id}`);

  // One category is exactly that account's lines, and its rows are bills.
  const software = await figureEntries(request, "expense_software", month);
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
    EXPENSE_ACCOUNTS.map((account) => figureEntries(request, account, month)),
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

interface AgedDocument {
  kind: string;
  id: number;
  number: string;
  due_date: string | null;
  days_past_due: number | null;
  balance_cents: number;
  path: string;
}

interface AgedRow {
  organization: string;
  buckets: { bucket: string; cents: number }[];
  total_cents: number;
  documents: AgedDocument[];
}

interface AgedPayload {
  side: string;
  day: string;
  rows: AgedRow[];
  totals: { buckets: { bucket: string; cents: number }[]; total_cents: number };
}

/** The aged balances for one side on one day, read through the API. */
async function aged(
  request: import("@playwright/test").APIRequestContext,
  params: Record<string, string>,
): Promise<AgedPayload> {
  const query = new URLSearchParams(params).toString();
  const response = await request.get(`/api/accounting/aged-balances?${query}`);
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as AgedPayload;
}

/** An account's balance in the books at the end of one day. */
async function bookBalance(
  request: import("@playwright/test").APIRequestContext,
  account: string,
  on: string,
): Promise<number> {
  const response = await request.get(
    `/api/accounting/balance?account=${account}&on=${on}`,
  );
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { balance_cents: number }).balance_cents;
}

/** A money figure on the page as the cents it stands for. */
function toCents(text: string): number {
  const digits = text.replace(/[^0-9.]/g, "");
  const [dollars = "0", fraction = ""] = digits.split(".");
  return Number(dollars) * 100 + Number((fraction + "00").slice(0, 2));
}

test("the aged balances page opens on customers and its figures are the books' own", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const today = isoDaysFromNow(0);

  await page.goto("/");
  await page.getByRole("link", { name: "Accounting" }).click();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await page.getByRole("link", { name: "Aged balances" }).click();
  await expect(page).toHaveURL(/\/accounting\/aged-balances$/);

  // The sample's rows, in the reply's order — the first row's name is the
  // API's, not the page's idea of it.
  const reply = await aged(request, { side: "customers", day: today });
  expect(reply.rows.length).toBeGreaterThan(0);
  const names = page.locator(".aged-table tbody .aged-toggle");
  await expect(names).toHaveCount(reply.rows.length);
  await expect(names.first()).toHaveText(reply.rows[0].organization);

  // The strip's five totals add up to the totals row's grand total...
  const figures = (
    await page.locator(".aged-strip li .num").allInnerTexts()
  ).map(toCents);
  expect(figures).toHaveLength(5);
  const grand = toCents(
    await page.locator(".aged-table tfoot .num").innerText(),
  );
  expect(figures.reduce((sum, cents) => sum + cents, 0)).toBe(grand);
  expect(grand).toBe(reply.totals.total_cents);

  // ...that grand total is Receivable in the books on that day (criterion 2),
  // and every one of the five parts holds money (criterion 4).
  expect(grand).toBe(await bookBalance(request, "receivable", today));
  expect(figures.every((cents) => cents > 0)).toBe(true);

  // Switching to Suppliers re-reads, and those totals are Payable.
  await page.getByRole("radio", { name: "Suppliers" }).click();
  await expect(page).toHaveURL(/side=suppliers/);
  const suppliers = await aged(request, { side: "suppliers", day: today });
  expect(suppliers.totals.total_cents).toBe(
    await bookBalance(request, "payable", today),
  );
  await expect(page.locator(".aged-table tfoot .num")).toHaveText(
    formatUsd(suppliers.totals.total_cents),
  );
  const owed = (await page.locator(".aged-strip li .num").allInnerTexts()).map(
    toCents,
  );
  expect(owed.every((cents) => cents > 0)).toBe(true);

  // The date picker moves to an earlier day: the figures change and match
  // that day's balance in the books.
  const earlier = isoDaysFromNow(-30);
  await page.getByLabel("As of").fill(earlier);
  await expect(page).toHaveURL(new RegExp(`day=${earlier}`));
  const past = await aged(request, { side: "suppliers", day: earlier });
  expect(past.totals.total_cents).not.toBe(suppliers.totals.total_cents);
  expect(past.totals.total_cents).toBe(
    await bookBalance(request, "payable", earlier),
  );
  await expect(page.locator(".aged-table tfoot .num")).toHaveText(
    formatUsd(past.totals.total_cents),
  );

  // The chosen side and day survive a refresh...
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`side=suppliers&day=${earlier}`));
  await expect(page.getByRole("radio", { name: "Suppliers" })).toBeChecked();
  await expect(page.locator(".aged-table tfoot .num")).toHaveText(
    formatUsd(past.totals.total_cents),
  );

  // ...and back returns to the day before it.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`side=suppliers&day=${today}`));
  await expect(page.locator(".aged-table tfoot .num")).toHaveText(
    formatUsd(suppliers.totals.total_cents),
  );

  expect(consoleErrors()).toEqual([]);
});

test("clicking a row lists the open records behind it, each opening its page", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const today = isoDaysFromNow(0);
  const reply = await aged(request, { side: "customers", day: today });
  const row = reply.rows.reduce((deepest, candidate) =>
    candidate.documents.length > deepest.documents.length ? candidate : deepest,
  );
  expect(row.documents.length).toBeGreaterThan(0);

  await page.goto("/accounting/aged-balances");
  const toggle = page.getByRole("button", { name: row.organization });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  // One line per open record: number, due date, days past due and balance.
  const lines = page.locator(".aged-documents li");
  await expect(lines).toHaveCount(row.documents.length);
  for (const [index, document] of row.documents.entries()) {
    const line = lines.nth(index);
    await expect(line).toContainText(document.number);
    if (document.due_date) {
      await expect(line).toContainText(displayDate(document.due_date));
    }
    await expect(line).toContainText(
      document.days_past_due === null
        ? "Not yet due"
        : `${document.days_past_due} days past due`,
    );
    await expect(line).toContainText(formatUsd(document.balance_cents));
  }

  // Every link goes to that record's own page, and the first one opens it.
  for (const [index, document] of row.documents.entries()) {
    await expect(lines.nth(index).locator("a")).toHaveAttribute(
      "href",
      document.path,
    );
  }
  const first = row.documents[0];
  await lines.nth(0).locator("a").click();
  await expect(page).toHaveURL(new RegExp(`${first.path}$`));
  const record = (await (
    await request.get(first.path.replace("/money/", "/api/"))
  ).json()) as { number?: string | null; bill_number?: string };
  await expect(page.locator(".page-title h2")).toHaveText(
    first.kind === "invoice"
      ? (record.number ?? "")
      : (record.bill_number ?? ""),
  );

  expect(consoleErrors()).toEqual([]);
});

interface BalanceFigureRow {
  account: string;
  balance_cents: number;
}

interface BalanceSheetReply {
  day: string;
  left: BalanceFigureRow[];
  right: BalanceFigureRow[];
  left_total_cents: number;
  right_total_cents: number;
  difference_cents: number;
}

/** The balance sheet on one day, read through the API. */
async function balanceSheet(
  request: import("@playwright/test").APIRequestContext,
  day: string,
): Promise<BalanceSheetReply> {
  const response = await request.get(
    `/api/accounting/balance-sheet?day=${day}`,
  );
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as BalanceSheetReply;
}

/** What a figure's button on the page is called: its name and its money. */
function figureName(row: BalanceFigureRow): string {
  return `${figureLabel(row.account as BalanceFigure)}: ${formatUsd(row.balance_cents)}`;
}

/** Every figure of a reply on the page, each in the column that carries it. */
async function expectFigures(
  page: import("@playwright/test").Page,
  reply: BalanceSheetReply,
): Promise<void> {
  for (const [side, rows] of [reply.left, reply.right].entries()) {
    for (const row of rows) {
      await expect(
        page
          .locator(".balance-column")
          .nth(side)
          .getByRole("button", { name: figureName(row), exact: true }),
        `${row.account} on ${reply.day}`,
      ).toBeVisible();
    }
  }
}

/** What a reply must stand on (criterion 2): each of the five accounts
 * equals the books' own balance route on that day, the totals sum their own
 * sides, and the two sides agree. */
async function expectTheBooksHold(
  request: import("@playwright/test").APIRequestContext,
  reply: BalanceSheetReply,
): Promise<void> {
  const figures = Object.fromEntries(
    [...reply.left, ...reply.right].map((row) => [
      row.account,
      row.balance_cents,
    ]),
  );
  for (const account of [
    "cash",
    "receivable",
    "payable",
    "tax_payable",
    "owners_equity",
  ]) {
    expect(
      await bookBalance(request, account, reply.day),
      `${account} on ${reply.day}`,
    ).toBe(figures[account]);
  }
  expect(reply.left_total_cents, `left total on ${reply.day}`).toBe(
    figures.cash + figures.receivable,
  );
  expect(reply.right_total_cents, `right total on ${reply.day}`).toBe(
    figures.payable +
      figures.tax_payable +
      figures.owners_equity +
      figures.profit,
  );
  expect(reply.left_total_cents, reply.day).toBe(reply.right_total_cents);
  expect(reply.difference_cents, reply.day).toBe(0);
}

/** The twelve days the slider stops on, the way the page works them out. */
const STOPS = balanceStops();

test("the balance sheet opens on today with its six figures, each the books' own", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const today = isoDaysFromNow(0);

  // From the top bar, as a reader arrives: the page opens on today.
  await page.goto("/");
  await page.getByRole("link", { name: "Accounting" }).click();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);
  await page.getByRole("link", { name: "Balance sheet" }).click();
  await expect(page).toHaveURL(/\/accounting\/balance-sheet$/);
  await expect(page.locator("#balance-day")).toHaveValue(
    String(STOPS.length - 1),
  );
  await expect(page.locator(".balance-slider-day")).toHaveText(
    formatDate(today),
  );

  const reply = await balanceSheet(request, today);
  expect(reply.day).toBe(today);
  const figures = Object.fromEntries(
    [...reply.left, ...reply.right].map((row) => [
      row.account,
      row.balance_cents,
    ]),
  );
  expect(Object.keys(figures)).toHaveLength(6);

  // Each of the five accounts, both totals and the difference stand on the
  // books (criterion 2)...
  await expectTheBooksHold(request, reply);
  // ...the page shows every figure of that reply, and says so plainly.
  await expectFigures(page, reply);
  await expect(page.locator(".balance-status")).toHaveText(
    `Both sides balance at ${formatUsd(reply.left_total_cents)}.`,
  );

  // Six figures above zero, six segments drawn above the columns
  // (criterion 4).
  expect(
    Object.values(figures).every((cents) => cents > 0),
    JSON.stringify(figures),
  ).toBe(true);
  await expect(
    page.locator(".balance-bars path.recharts-rectangle"),
  ).toHaveCount(6);

  expect(consoleErrors()).toEqual([]);
});

test("the slider redraws the figures for an earlier stop, set and by keyboard, and keeps it", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const index = STOPS.length - 3;
  const stop = STOPS[index];
  const previous = STOPS[index - 1];

  // Set to the stop directly: the URL names the day, the handle sits on it
  // and the figures are that day's books.
  await page.goto(`/accounting/balance-sheet?day=${stop}`);
  await expect(page.locator("#balance-day")).toHaveValue(String(index));
  await expect(page.locator(".balance-slider-day")).toHaveText(
    formatDate(stop),
  );
  const atStop = await balanceSheet(request, stop);
  await expectTheBooksHold(request, atStop);
  await expectFigures(page, atStop);

  // The keyboard path: focus the handle and step back one stop.
  await page.locator("#balance-day").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(new RegExp(`day=${previous}$`));
  await expect(page.locator("#balance-day")).toHaveValue(String(index - 1));
  await expect(page.locator(".balance-slider-day")).toHaveText(
    formatDate(previous),
  );
  const atPrevious = await balanceSheet(request, previous);
  await expectTheBooksHold(request, atPrevious);
  await expectFigures(page, atPrevious);
  // The figures moved: the two stops are not the same day's books.
  expect(atPrevious.left_total_cents).not.toBe(atStop.left_total_cents);

  // Refresh keeps it...
  await page.reload();
  await expect(page.locator("#balance-day")).toHaveValue(String(index - 1));
  await expect(page.locator(".balance-slider-day")).toHaveText(
    formatDate(previous),
  );

  // ...and back returns to the stop before it.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`day=${stop}$`));
  await expect(page.locator("#balance-day")).toHaveValue(String(index));

  expect(consoleErrors()).toEqual([]);
});

test("clicking a figure lists the entries the books hold for it up to that stop, totalling it", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const stop = STOPS[STOPS.length - 3];
  const reply = await balanceSheet(request, stop);
  const cash = reply.left.find((row) => row.account === "cash")!;

  await page.goto(`/accounting/balance-sheet?day=${stop}`);
  const cashButton = page
    .locator(".balance-column")
    .nth(0)
    .getByRole("button", { name: figureName(cash), exact: true });
  await expect(cashButton).toBeVisible();

  // Every line on Cash from the books' first entry up to that stop, with no
  // lower bound at all (criterion 3, accounting decision 27).
  const rows = await figureEntries(request, "cash", { to: stop });
  expect(rows.length).toBeGreaterThan(0);
  await cashButton.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(rows.length);

  // The list totals the figure it came from, and every row links to the
  // record behind it.
  expect(await dialogTotal(dialog)).toBe(cash.balance_cents);
  const links = dialog.locator("li a");
  await expect(links).toHaveCount(rows.length);
  for (let index = 0; index < rows.length; index += 1) {
    expect(await links.nth(index).getAttribute("href")).toMatch(
      /^\/(money\/|settings)/,
    );
  }

  expect(consoleErrors()).toEqual([]);
});

test("all six figures are above zero at every stop on the sample", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);

  for (const day of STOPS) {
    const reply = await balanceSheet(request, day);
    expect(reply.day).toBe(day);
    const six = [...reply.left, ...reply.right];
    expect(six.map((row) => row.account)).toEqual([
      "cash",
      "receivable",
      "payable",
      "tax_payable",
      "owners_equity",
      "profit",
    ]);
    for (const row of six) {
      expect(row.balance_cents, `${row.account} on ${day}`).toBeGreaterThan(0);
    }
    // Every figure at every stop is the books' own, and the sides agree
    // (criterion 2 read stop by stop, not only on the day the page opens).
    await expectTheBooksHold(request, reply);
  }

  expect(consoleErrors()).toEqual([]);
});

test("no page in the Accounting section says what is coming", async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  const pages = [
    { path: "profit-and-loss", label: "Profit and loss" },
    { path: "balance-sheet", label: "Balance sheet" },
    { path: "journal", label: "Journal" },
    { path: "aged-balances", label: "Aged balances" },
  ];

  await page.goto("/accounting/profit-and-loss");
  for (const { path, label } of pages) {
    await page.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/accounting/${path}$`));
    await expect(page.getByText(/^Coming soon:/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: label })).toBeVisible();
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
  await page.getByLabel("Account", { exact: true }).selectOption("receivable");
  await expect(page.locator(".entry")).toHaveCount(receivable.entries.length);
  await expect(page.locator(".entry", { hasText: "Receivable" })).toHaveCount(
    receivable.entries.length,
  );

  // The dates: this month of the sample, which is not all of it.
  await page.getByLabel("Account", { exact: true }).selectOption("");
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const today = isoDaysFromNow(0);
  const thisMonth = await entries(request, { from: monthStart, to: today });
  const everyEntry = await entries(request, { limit: "200" });
  expect(thisMonth.entries.length).toBeGreaterThan(0);
  expect(thisMonth.entries.length).toBeLessThan(everyEntry.entries.length);
  await page.getByLabel("From").fill(monthStart);
  await page.getByLabel("To").fill(today);
  // Both dates are in the line and the account filter is gone: the page reads
  // its filters from the URL, so the URL is what the counts below come from.
  await expect(page).toHaveURL(new RegExp(`from=${monthStart}`));
  await expect(page).toHaveURL(new RegExp(`to=${today}`));
  await expect(page).not.toHaveURL(/account=/);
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
