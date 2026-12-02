import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  api,
  type AccountEntry,
  type ProfitAndLossFigures,
  type ProfitAndLossPayload,
} from "../../api/client";
import { monthLabel } from "../../lib/charts";
import { formatUsd, parseUsdToCents } from "../../lib/money";
import {
  changeOf,
  chartRange,
  currentPeriod,
  formatChange,
  periodOf,
  previousPeriod,
} from "../../lib/pl";
import ProfitAndLoss from "./ProfitAndLoss";

vi.mock("../../api/client", () => ({
  api: { accounting: { profitAndLoss: vi.fn(), entriesFor: vi.fn() } },
}));

/**
 * jsdom has no layout to measure, so the chart container reports one fixed
 * size and Recharts draws its real SVG instead of waiting for a resize.
 */
class StubResizeObserver {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element) {
    this.callback(
      [
        { target, contentRect: { width: 600, height: 300 } },
      ] as unknown as ResizeObserverEntry[],
      this as unknown as ResizeObserver,
    );
  }

  unobserve() {}

  disconnect() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});

/** A month's revenue in the fixture: its own number times eleven thousand,
 * so every period the page can ask for has figures of its own. */
function revenueFor(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [, toMonth] = to.split("-").map(Number);
  if (fromYear < 2024) {
    return 0;
  }
  return fromMonth * 10_000 + toMonth * 1_000;
}

/** Software in the fixture, one thousand per month of the range's start. */
function softwareFor(from: string): number {
  const [year, month] = from.split("-").map(Number);
  return year < 2024 ? 0 : month * 1_000;
}

function figuresFor(from: string, to: string): ProfitAndLossFigures {
  const revenue = revenueFor(from, to);
  const software = softwareFor(from);
  return {
    revenue_cents: revenue,
    expenses: {
      Software: software,
      Contractors: 0,
      Travel: 0,
      Office: 0,
      Marketing: 0,
      Other: 0,
    },
    expenses_cents: software,
    profit_cents: revenue - software,
    margin_thousandths:
      revenue === 0
        ? null
        : Math.round(((revenue - software) * 100_000) / revenue),
  };
}

/** Every month a range touches, so the chart's read answers with twelve. */
function monthsBetween(from: string, to: string): string[] {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  const keys: string[] = [];
  for (
    let index = fromYear * 12 + fromMonth - 1;
    index <= toYear * 12 + toMonth - 1;
    index += 1
  ) {
    keys.push(
      `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`,
    );
  }
  return keys;
}

function payloadFor(from: string, to: string): ProfitAndLossPayload {
  return {
    from,
    to,
    months: monthsBetween(from, to).map((month) => ({
      month,
      ...figuresFor(`${month}-01`, `${month}-01`),
    })),
    totals: figuresFor(from, to),
  };
}

function entry(partial: Partial<AccountEntry>): AccountEntry {
  return {
    entry_id: 1,
    entry_date: "2026-11-01",
    event: "issue_invoice",
    record_kind: "invoice",
    record_id: 7,
    reverses_entry_id: null,
    debit_cents: null,
    credit_cents: null,
    created_by: null,
    account: "revenue",
    ...partial,
  };
}

/** The entries each figure's accounts hold in the fixture: two invoices
 * behind revenue, one bill behind Software, and both behind profit. */
function entriesFor(
  accounts: string[],
  from: string,
  to: string,
): AccountEntry[] {
  const rows: AccountEntry[] = [];
  if (accounts.includes("revenue")) {
    const total = revenueFor(from, to);
    const first = Math.round(total * 0.6);
    rows.push(
      entry({ entry_id: 1, entry_date: from, credit_cents: first }),
      entry({
        entry_id: 2,
        entry_date: from,
        credit_cents: total - first,
        record_id: 9,
      }),
    );
  }
  if (accounts.includes("expense_software")) {
    rows.push(
      entry({
        entry_id: 3,
        entry_date: from,
        event: "add_bill",
        record_kind: "bill",
        record_id: 4,
        account: "expense_software",
        debit_cents: softwareFor(from),
        credit_cents: null,
      }),
    );
  }
  return rows;
}

/** Where the router is, so a test can read the query string the page wrote. */
function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">
      {location.pathname}
      {location.search}
    </span>
  );
}

/** A button that changes the query string on the mounted route, the way a
 * link from elsewhere would — not by arriving at a new address. */
function QueryDriver() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() =>
        navigate("/accounting/profit-and-loss?kind=quarter&on=2026-08")
      }
    >
      Drive the query
    </button>
  );
}

function renderPage(initial = "/accounting/profit-and-loss") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route
            path="/accounting/profit-and-loss"
            element={
              <>
                <ProfitAndLoss />
                <LocationProbe />
                <QueryDriver />
              </>
            }
          />
          <Route path="/money/invoices/:id" element={<p>Invoice page</p>} />
          <Route path="/money/bills" element={<p>Bills tab</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The chart's month labels, in the order they are drawn. */
function monthTicks(): string[] {
  return Array.from(
    document.querySelectorAll(
      ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value",
    ),
  ).map((node) => node.textContent ?? "");
}

/** The statement's rows are only there once the period and the one before
 * it have both landed, so every figure assertion waits for them. */
async function statementReady(): Promise<void> {
  await screen.findByRole("button", { name: "Revenue" });
}

function rowFor(figure: string): HTMLElement {
  const cell = screen.getByRole("button", { name: figure }).closest("tr");
  if (!cell) {
    throw new Error(`No statement row for ${figure}`);
  }
  return cell as HTMLElement;
}

function amountIn(figure: string): string | null {
  return within(rowFor(figure)).queryAllByRole("cell")[0]?.textContent ?? null;
}

function changeIn(figure: string): string | null {
  return within(rowFor(figure)).queryAllByRole("cell")[1]?.textContent ?? null;
}

/** The signed cents in an open drill-down, added up the way the page does. */
async function dialogCents(dialog: HTMLElement): Promise<number> {
  const items = await within(dialog).findAllByRole("listitem");
  return items.reduce((sum, item) => {
    const text = item.querySelector(".num")?.textContent ?? "";
    const value = parseUsdToCents(text.replace("-", "")) ?? 0;
    return sum + (text.startsWith("-") ? -value : value);
  }, 0);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.accounting.profitAndLoss).mockImplementation(
    async (from = "2026-01-01", to = "2026-01-31") => payloadFor(from, to),
  );
  vi.mocked(api.accounting.entriesFor).mockImplementation(
    async (accounts, from, to) => entriesFor(accounts, from, to),
  );
});

describe("the profit and loss page", () => {
  it("reads the chart's twelve months, the period and the one before it", async () => {
    renderPage();
    const today = new Date();
    const range = chartRange(today);
    const period = currentPeriod("month", today);
    const earlier = previousPeriod(period);

    await waitFor(() =>
      expect(api.accounting.profitAndLoss).toHaveBeenCalledTimes(3),
    );
    const read = vi.mocked(api.accounting.profitAndLoss);
    expect(read).toHaveBeenCalledWith(range.from, range.to);
    expect(read).toHaveBeenCalledWith(period.from, period.to);
    expect(read).toHaveBeenCalledWith(earlier.from, earlier.to);

    // The chart draws its twelve months, labelled, above the statement —
    // the months of the window this test asked for, so the assertion follows
    // the clock the way every other one here and in the e2e does.
    expect(
      await screen.findByRole("heading", { name: "Profit and loss" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(monthTicks()).toEqual(
        monthsBetween(range.from, range.to).map(monthLabel),
      ),
    );
    expect(
      screen.getByRole("heading", { name: `Statement for ${period.label}` }),
    ).toBeTruthy();
    await statementReady();
    expect(amountIn("Revenue")).toBe(
      formatUsd(revenueFor(period.from, period.to)),
    );
    expect(changeIn("Revenue")).toBe(
      formatChange(
        changeOf(
          revenueFor(period.from, period.to),
          revenueFor(earlier.from, earlier.to),
          "percent",
        ),
      ),
    );
  });

  it("moves the period with the switch and the arrows, and the figures follow", async () => {
    renderPage();
    const today = new Date();
    const month = currentPeriod("month", today);
    await statementReady();

    // The switch keeps the anchor month and takes the quarter it sits in.
    fireEvent.click(screen.getByRole("radio", { name: "Quarter" }));
    const quarter = periodOf("quarter", month.on);
    expect(
      await screen.findByRole("heading", {
        name: `Statement for ${quarter.label}`,
      }),
    ).toBeTruthy();
    expect(screen.getByTestId("location").textContent).toBe(
      `/accounting/profit-and-loss?kind=quarter&on=${month.on}`,
    );
    await statementReady();
    expect(amountIn("Revenue")).toBe(
      formatUsd(revenueFor(quarter.from, quarter.to)),
    );

    // The arrow steps back one quarter, and forward again to the limit.
    fireEvent.click(screen.getByRole("button", { name: "Previous period" }));
    const earlier = previousPeriod(quarter);
    expect(
      await screen.findByRole("heading", {
        name: `Statement for ${earlier.label}`,
      }),
    ).toBeTruthy();
    expect(screen.getByTestId("location").textContent).toBe(
      `/accounting/profit-and-loss?kind=quarter&on=${earlier.on}`,
    );
    await statementReady();
    expect(amountIn("Revenue")).toBe(
      formatUsd(revenueFor(earlier.from, earlier.to)),
    );
    const next = screen.getByRole("button", {
      name: "Next period",
    }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(
      await screen.findByRole("heading", {
        name: `Statement for ${quarter.label}`,
      }),
    ).toBeTruthy();
    await statementReady();
    expect(
      (
        screen.getByRole("button", {
          name: "Next period",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("stops a future period in the query string at the one holding today", async () => {
    // A hand-edited ?kind=&on= naming a period still to come: the page
    // shows the period holding today rather than a future one of zeros,
    // and the forward arrow has nowhere left to go (accounting decision
    // 20).
    renderPage("/accounting/profit-and-loss?kind=month&on=2099-05");
    const today = new Date();
    const current = currentPeriod("month", today);

    expect(
      await screen.findByRole("heading", {
        name: `Statement for ${current.label}`,
      }),
    ).toBeTruthy();
    await statementReady();
    expect(api.accounting.profitAndLoss).toHaveBeenCalledWith(
      current.from,
      current.to,
    );
    expect(
      (
        screen.getByRole("button", {
          name: "Next period",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("takes the same period from the query string on the mounted route", async () => {
    renderPage();
    const today = new Date();
    await screen.findByRole("heading", {
      name: `Statement for ${currentPeriod("month", today).label}`,
    });

    fireEvent.click(screen.getByRole("button", { name: "Drive the query" }));

    expect(
      await screen.findByRole("heading", { name: "Statement for Q3 2026" }),
    ).toBeTruthy();
    await statementReady();
    expect(screen.getByTestId("location").textContent).toBe(
      "/accounting/profit-and-loss?kind=quarter&on=2026-08",
    );
    const quarter = periodOf("quarter", "2026-08");
    expect(amountIn("Revenue")).toBe(
      formatUsd(revenueFor(quarter.from, quarter.to)),
    );
    expect(amountIn("Revenue")).not.toBe(
      formatUsd(
        revenueFor(
          currentPeriod("month", today).from,
          currentPeriod("month", today).to,
        ),
      ),
    );
  });

  it("says on the page that profit is not the same as cash", async () => {
    renderPage();

    expect(
      await screen.findByText(/profit is not the same as cash/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Revenue counts when an invoice is issued/),
    ).toBeTruthy();
  });

  it("opens the entries behind a figure, linked and totalling it", async () => {
    renderPage();
    const today = new Date();
    const period = currentPeriod("month", today);
    await statementReady();

    fireEvent.click(screen.getByRole("button", { name: "Revenue" }));

    const dialog = await screen.findByRole("dialog");
    expect(api.accounting.entriesFor).toHaveBeenCalledWith(
      ["revenue"],
      period.from,
      period.to,
    );
    const rows = await within(dialog).findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(await within(dialog).findAllByText("Invoice issued")).toHaveLength(
      2,
    );
    const links = within(dialog).getAllByRole("link", { name: "Invoice" });
    expect(links[0].getAttribute("href")).toBe("/money/invoices/7");
    expect(links[1].getAttribute("href")).toBe("/money/invoices/9");
    // The list adds up to the figure it came from.
    expect(await dialogCents(dialog)).toBe(revenueFor(period.from, period.to));
    expect(within(dialog).getByText("Total Revenue")).toBeTruthy();
    expect(
      within(dialog).getByText(formatUsd(revenueFor(period.from, period.to))),
    ).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens profit's own entries from the chart's profit line", async () => {
    renderPage();
    const today = new Date();
    const month = currentPeriod("month", today);
    await statementReady();

    const dotLabel = `Profit, ${month.label.split(" ")[0]}`;
    await waitFor(() =>
      expect(document.querySelector(`[aria-label="${dotLabel}"]`)).toBeTruthy(),
    );
    const dot = document.querySelector(`[aria-label="${dotLabel}"]`);
    fireEvent.click(dot as Element);

    const dialog = await screen.findByRole("dialog");
    // Profit's entries are revenue's plus the expenses': seven accounts, for
    // the month the point belongs to rather than the statement's period.
    expect(api.accounting.entriesFor).toHaveBeenCalledWith(
      [
        "revenue",
        "expense_software",
        "expense_contractors",
        "expense_travel",
        "expense_office",
        "expense_marketing",
        "expense_other",
      ],
      month.from,
      month.to,
    );
    expect(api.accounting.entriesFor).toHaveBeenCalledTimes(1);
    expect(await dialogCents(dialog)).toBe(
      revenueFor(month.from, month.to) - softwareFor(month.from),
    );
    expect(within(dialog).getByText("Total Profit")).toBeTruthy();
  });

  it("opens the margin's entries as the profit's, totalling the profit", async () => {
    renderPage();
    const today = new Date();
    const month = currentPeriod("month", today);
    await statementReady();

    fireEvent.click(screen.getByRole("button", { name: "Profit margin" }));

    const dialog = await screen.findByRole("dialog");
    // The margin is profit over revenue, so its entries are the profit's
    // (accounting decision 21) and they total the profit.
    expect(api.accounting.entriesFor).toHaveBeenCalledWith(
      [
        "revenue",
        "expense_software",
        "expense_contractors",
        "expense_travel",
        "expense_office",
        "expense_marketing",
        "expense_other",
      ],
      month.from,
      month.to,
    );
    expect(await dialogCents(dialog)).toBe(
      revenueFor(month.from, month.to) - softwareFor(month.from),
    );
    expect(within(dialog).getByText("Total Profit")).toBeTruthy();
  });

  it("shows zeros, New and no margin for a period with nothing in it", async () => {
    renderPage("/accounting/profit-and-loss?kind=month&on=2020-01");

    expect(
      await screen.findByRole("heading", { name: "Statement for Jan 2020" }),
    ).toBeTruthy();
    await statementReady();
    expect(amountIn("Revenue")).toBe("$0");
    expect(amountIn("Profit margin")).toBe("—");
    for (const figure of [
      "Revenue",
      "Software",
      "Total expenses",
      "Profit",
      "Profit margin",
    ]) {
      expect(changeIn(figure), figure).toBe("New");
    }
  });

  it("says so when a read fails", async () => {
    vi.mocked(api.accounting.profitAndLoss).mockRejectedValue(
      new Error("the books are away"),
    );

    renderPage();

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      "Could not load the profit and loss figures.",
      "Could not load the statement.",
    ]);
  });

  it("keeps the dialog open and says so when the entries fail", async () => {
    renderPage();
    await statementReady();
    vi.mocked(api.accounting.entriesFor).mockRejectedValue(
      new Error("one account refused"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Revenue" }));

    const dialog = await screen.findByRole("dialog");
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("Could not load the entries.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
