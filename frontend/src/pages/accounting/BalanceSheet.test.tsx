/** The Balance sheet page: the day from the query string and its rules, the
 * slider over the twelve stops, the two columns with their totals and the
 * status line, and the entries behind any figure (accounting decisions 25
 * to 27). */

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

import { accountingApi, type BalanceSheetPayload } from "../../api/accounting";
import { api, type AccountEntry } from "../../api/client";
import { balanceStops, figureAccounts } from "../../lib/balance";
import { formatDate } from "../../lib/dates";
import { formatUsd, parseUsdToCents } from "../../lib/money";
import BalanceSheet from "./BalanceSheet";

vi.mock("../../api/accounting", () => ({
  accountingApi: { balanceSheet: vi.fn() },
}));

vi.mock("../../api/client", () => ({
  api: { accounting: { entriesFor: vi.fn() } },
}));

/** The sample's figures on a day both sides agree on: 150,000 cents each. */
const BALANCED: BalanceSheetPayload = {
  day: "2026-12-01",
  left: [
    { account: "cash", balance_cents: 100_000 },
    { account: "receivable", balance_cents: 50_000 },
  ],
  right: [
    { account: "payable", balance_cents: 20_000 },
    { account: "tax_payable", balance_cents: 10_000 },
    { account: "owners_equity", balance_cents: 40_000 },
    { account: "profit", balance_cents: 80_000 },
  ],
  left_total_cents: 150_000,
  right_total_cents: 150_000,
  difference_cents: 0,
};

/** The same books with the right side short by $123.45. */
const DIFFERING: BalanceSheetPayload = {
  ...BALANCED,
  right: [
    { account: "payable", balance_cents: 20_000 },
    { account: "tax_payable", balance_cents: 10_000 },
    { account: "owners_equity", balance_cents: 40_000 },
    { account: "profit", balance_cents: 67_655 },
  ],
  right_total_cents: 137_655,
  difference_cents: 12_345,
};

/** A year running at a loss: the sides still balance with profit below zero. */
const LOSS: BalanceSheetPayload = {
  day: "2026-12-01",
  left: [
    { account: "cash", balance_cents: -62_920 },
    { account: "receivable", balance_cents: 68_875 },
  ],
  right: [
    { account: "payable", balance_cents: 60_000 },
    { account: "tax_payable", balance_cents: 8_875 },
    { account: "owners_equity", balance_cents: -50_000 },
    { account: "profit", balance_cents: -12_920 },
  ],
  left_total_cents: 5_955,
  right_total_cents: 5_955,
  difference_cents: 0,
};

function entry(
  entryId: number,
  entryDate: string,
  event: string,
  recordKind: string,
  recordId: number,
  account: string,
  debit: number | null,
  credit: number | null,
): AccountEntry {
  const path =
    recordKind === "invoice" || recordKind === "payment"
      ? `/money/invoices/${recordKind === "invoice" ? recordId : 7}`
      : recordKind === "bill"
        ? `/money/bills/${recordId}`
        : "/settings";
  const label =
    recordKind === "settings"
      ? "Settings"
      : recordKind === "payment"
        ? "Payment on INV-0007"
        : recordKind === "bill"
          ? "BILL-0009"
          : "INV-0007";
  return {
    entry_id: entryId,
    entry_date: entryDate,
    event,
    record_kind: recordKind,
    record_id: recordId,
    reverses_entry_id: null,
    created_by: null,
    account,
    debit_cents: debit,
    credit_cents: credit,
    record_path: path,
    record_label: label,
  };
}

/** One line per account, signed the way each figure reads it: cash totals
 * 100,000 and profit's seven total 80,000. */
const BOOK: AccountEntry[] = [
  entry(
    1,
    "2026-01-02",
    "opening_balance",
    "settings",
    1,
    "cash",
    null,
    50_000,
  ),
  entry(2, "2026-02-03", "record_payment", "payment", 3, "cash", 150_000, null),
  entry(
    3,
    "2026-03-04",
    "issue_invoice",
    "invoice",
    7,
    "receivable",
    50_000,
    null,
  ),
  entry(4, "2026-03-04", "add_bill", "bill", 9, "payable", null, 20_000),
  entry(
    5,
    "2026-03-04",
    "issue_invoice",
    "invoice",
    7,
    "tax_payable",
    null,
    10_000,
  ),
  entry(
    6,
    "2026-01-02",
    "opening_balance",
    "settings",
    1,
    "owners_equity",
    null,
    40_000,
  ),
  entry(
    7,
    "2026-03-04",
    "issue_invoice",
    "invoice",
    7,
    "revenue",
    null,
    90_000,
  ),
  entry(
    8,
    "2026-03-04",
    "add_bill",
    "bill",
    9,
    "expense_software",
    10_000,
    null,
  ),
];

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
function QueryDriver({ day }: { day: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(`/accounting/balance-sheet?day=${day}`)}
    >
      Drive the query
    </button>
  );
}

function renderPage(initial = "/accounting/balance-sheet", driverDay = "") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route
            path="/accounting/balance-sheet"
            element={
              <>
                <BalanceSheet />
                <LocationProbe />
                <QueryDriver day={driverDay} />
              </>
            }
          />
          <Route path="/money/invoices/:id" element={<p>Invoice page</p>} />
          <Route path="/money/bills" element={<p>Bills tab</p>} />
          <Route path="/settings" element={<p>Settings</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The two columns, in the order they are drawn. */
function columns(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".balance-column"));
}

/** The money in an open dialog's rows, added up the way the page signs them. */
async function dialogCents(dialog: HTMLElement): Promise<number> {
  const items = await within(dialog).findAllByRole("listitem");
  return items.reduce((sum, item) => {
    const text = item.querySelector(".num")?.textContent ?? "";
    const value = parseUsdToCents(text.replace("-", "")) ?? 0;
    return sum + (text.startsWith("-") ? -value : value);
  }, 0);
}

/** A real date that is not one of the stops: five days before the fourth
 * stop lands in the middle of that month. */
function betweenStops(): string {
  const [year, month, day] = stops[3].split("-").map(Number);
  const mid = new Date(year, month - 1, day - 5);
  return isoOf(mid);
}

function beforeWindow(): string {
  const [year, month, day] = stops[0].split("-").map(Number);
  return isoOf(new Date(year, month - 1, day - 30));
}

function afterToday(): string {
  const [year, month, day] = stops[stops.length - 1].split("-").map(Number);
  return isoOf(new Date(year, month - 1, day + 1));
}

function isoOf(day: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

const stops = balanceStops();

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(accountingApi.balanceSheet).mockImplementation(async (day) => ({
    ...BALANCED,
    day,
  }));
  vi.mocked(api.accounting.entriesFor).mockImplementation(async (accounts) =>
    BOOK.filter((row) => accounts.includes(row.account)),
  );
});

describe("the balance sheet page", () => {
  it("shows the two columns in the reply's order with every figure and both totals", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Balance sheet" }),
    ).toBeTruthy();
    await waitFor(() => expect(columns()).toHaveLength(2));

    const [left, right] = columns();
    expect(within(left).getByText("What the business owns")).toBeTruthy();
    expect(
      within(right).getByText("What it owes and what belongs to the owner"),
    ).toBeTruthy();

    // The figures in the reply's order, each named beside its color.
    const names = (column: HTMLElement) =>
      within(column)
        .getAllByRole("listitem")
        .map((item) => item.textContent ?? "");
    expect(names(left)[0]).toContain("Cash");
    expect(names(left)[1]).toContain("Receivable");
    expect(names(right)[0]).toContain("Payable");
    expect(names(right)[1]).toContain("Tax payable");
    expect(names(right)[2]).toContain("Owner's equity");
    expect(names(right)[3]).toContain("Profit to date");
    expect(document.querySelectorAll(".chip-dot")).toHaveLength(6);
    for (const [column, figure, cents] of [
      [left, "Cash", 100_000],
      [left, "Receivable", 50_000],
      [right, "Payable", 20_000],
      [right, "Tax payable", 10_000],
      [right, "Owner's equity", 40_000],
      [right, "Profit to date", 80_000],
    ] as const) {
      const button = within(column).getByRole("button", {
        name: `${figure}: ${formatUsd(cents)}`,
      });
      expect(button.className).toContain("num");
      expect(button.textContent).toBe(formatUsd(cents));
      expect(within(column).getByText(figure)).toBeTruthy();
    }

    // Both totals at the foot of their own column.
    for (const column of columns()) {
      const total = within(column).getByText("Total").parentElement;
      expect(within(total as HTMLElement).getByText("$1,500")).toBeTruthy();
    }
  });

  it("says the sides balance, and names the difference when they do not", async () => {
    const first = renderPage();
    const balanced = await screen.findByText(/Both sides balance at/);
    expect(balanced.textContent).toContain("$1,500");
    expect(screen.queryByText(/differ by/)).toBeNull();
    first.unmount();

    vi.mocked(accountingApi.balanceSheet).mockImplementation(async (day) => ({
      ...DIFFERING,
      day,
    }));
    renderPage();

    const line = await screen.findByText(/The two sides differ by/);
    expect(line.textContent).toBe("The two sides differ by $123.45.");
    expect(screen.queryByText(/Both sides balance/)).toBeNull();
  });

  it("says the sides balance while the profit figure is negative", async () => {
    vi.mocked(accountingApi.balanceSheet).mockImplementation(async (day) => ({
      ...LOSS,
      day,
    }));
    renderPage();

    const line = await screen.findByText(/Both sides balance at/);
    expect(line.textContent).toContain("$59.55");
    expect(
      screen.getByRole("button", { name: "Profit to date: -$129.20" }),
    ).toBeTruthy();
  });

  it("says so when the figures cannot be read", async () => {
    vi.mocked(accountingApi.balanceSheet).mockRejectedValue(
      new Error("the books are away"),
    );
    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load the balance sheet.");
    // The slider stands ready for the day the reader picks either way.
    expect(screen.getByRole("slider")).toBeTruthy();
  });

  it("takes a stop's own day from the query string", async () => {
    renderPage(`/accounting/balance-sheet?day=${stops[2]}`);

    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[2]),
    );
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("2");
    await waitFor(() =>
      expect(
        within(
          screen.getByRole("slider").parentElement as HTMLElement,
        ).getByText(formatDate(stops[2])),
      ).toBeTruthy(),
    );
  });

  it("carries the date in the label and the value, stepped over the stops", async () => {
    renderPage(`/accounting/balance-sheet?day=${stops[5]}`);
    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[5]),
    );

    const slider = screen.getByRole("slider");
    expect(slider.getAttribute("min")).toBe("0");
    expect(slider.getAttribute("max")).toBe(String(stops.length - 1));
    expect(slider.getAttribute("step")).toBe("1");
    // The label names the day it is on, not the index nobody sees...
    expect(
      within(slider.parentElement as HTMLElement).getByText(
        formatDate(stops[5]),
      ),
    ).toBeTruthy();
    // ...and so does the accessible value.
    expect(slider.getAttribute("aria-valuetext")).toBe(formatDate(stops[5]));
    expect(slider.getAttribute("aria-valuetext")).not.toBe("5");
  });

  it("writes the day it is moved to and reads it again", async () => {
    renderPage();
    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledTimes(1),
    );

    fireEvent.change(screen.getByRole("slider"), { target: { value: "4" } });

    expect(screen.getByTestId("location").textContent).toBe(
      `/accounting/balance-sheet?day=${stops[4]}`,
    );
    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[4]),
    );
    // One read for the day it opened on and one for the day moved to.
    expect(accountingApi.balanceSheet).toHaveBeenCalledTimes(2);
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("4");
  });

  it("takes a different day from the query string on the mounted route", async () => {
    renderPage("/accounting/balance-sheet", stops[8]);
    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[11]),
    );

    fireEvent.click(screen.getByRole("button", { name: "Drive the query" }));

    expect(screen.getByTestId("location").textContent).toBe(
      `/accounting/balance-sheet?day=${stops[8]}`,
    );
    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[8]),
    );
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("8");
    expect(
      within(screen.getByRole("slider").parentElement as HTMLElement).getByText(
        formatDate(stops[8]),
      ),
    ).toBeTruthy();
  });

  it.each([
    ["a malformed day", "not-a-day"],
    ["a day between two stops", betweenStops()],
    ["a day before the window", beforeWindow()],
    ["a day later than today", afterToday()],
  ])("reads %s as today", async (_label, day) => {
    renderPage(`/accounting/balance-sheet?day=${day}`);

    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[11]),
    );
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe(
      String(stops.length - 1),
    );
  });

  it("opens a figure's entries with its accounts, that day and no lower bound", async () => {
    renderPage(`/accounting/balance-sheet?day=${stops[3]}`);
    const cash = await screen.findByRole("button", {
      name: "Cash: $1,000",
    });
    expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[3]);

    // One account: the list is that account's own lines.
    fireEvent.click(cash);
    let dialog = await screen.findByRole("dialog");
    expect(api.accounting.entriesFor).toHaveBeenCalledWith(
      ["cash"],
      "",
      stops[3],
    );
    // The rows total the figure they came from: -500 + 1,500.
    expect(await dialogCents(dialog)).toBe(100_000);
    expect(within(dialog).getByText("Total Cash")).toBeTruthy();
    expect(within(dialog).getByText("$1,000")).toBeTruthy();
    // A single-account list names no account beside its rows.
    expect(within(dialog).queryByText("Cash")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Profit reads revenue's lines plus the six expenses': seven accounts,
    // and the rows carry the account each one moves.
    fireEvent.click(
      screen.getByRole("button", { name: "Profit to date: $800" }),
    );
    dialog = await screen.findByRole("dialog");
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
      "",
      stops[3],
    );
    const rows = await within(dialog).findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(dialog).getByText("Revenue")).toBeTruthy();
    expect(within(dialog).getByText("Software")).toBeTruthy();
    // The rows add up: 900 of revenue against 100 of expense.
    expect(await dialogCents(dialog)).toBe(80_000);
    expect(within(dialog).getByText("Total Profit to date")).toBeTruthy();
    expect(within(dialog).getByText("$800")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    // A column's total reads every account on that side together.
    fireEvent.click(
      within(columns()[0]).getByRole("button", {
        name: "What the business owns: $1,500",
      }),
    );
    dialog = await screen.findByRole("dialog");
    expect(api.accounting.entriesFor).toHaveBeenCalledWith(
      ["cash", "receivable"],
      "",
      stops[3],
    );
    expect(await dialogCents(dialog)).toBe(150_000);
    const foot = within(dialog).getByText("Total");
    expect(within(foot as HTMLElement).getByText("$1,500")).toBeTruthy();
  });

  it("shows the plain empty line when the figure has no entries", async () => {
    vi.mocked(api.accounting.entriesFor).mockResolvedValue([]);
    renderPage();
    const cash = await screen.findByRole("button", {
      name: "Cash: $1,000",
    });
    expect(accountingApi.balanceSheet).toHaveBeenCalledTimes(1);

    fireEvent.click(cash);

    const dialog = await screen.findByRole("dialog");
    // The dialog is titled by one day, so the empty line is about that day
    // rather than Profit and loss's period.
    expect(
      await within(dialog).findByText("No entries on this day."),
    ).toBeTruthy();
    expect(within(dialog).queryByRole("listitem")).toBeNull();
  });

  it("links a bill row to the bill itself", async () => {
    renderPage();
    const payable = await screen.findByRole("button", {
      name: "Payable: $200",
    });

    fireEvent.click(payable);

    const dialog = await screen.findByRole("dialog");
    // The entries read already carries the bill's own path, so a click
    // reaches the bill rather than stopping at the Bills tab.
    const bill = await within(dialog).findByRole("link", { name: "Bill" });
    expect(bill.getAttribute("href")).toBe("/money/bills/9");
  });

  it("keeps the Bills tab as the fallback for a bill row with no path", async () => {
    vi.mocked(api.accounting.entriesFor).mockImplementation(async (accounts) =>
      BOOK.filter(
        (row) => accounts.includes(row.account) && row.record_kind === "bill",
      ).map((row) => ({ ...row, record_path: undefined })),
    );
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Payable: $200" }),
    );

    const dialog = await screen.findByRole("dialog");
    const bill = await within(dialog).findByRole("link", { name: "Bill" });
    expect(bill.getAttribute("href")).toBe("/money/bills");
  });

  it("keeps the dialog open and says why when the entries fail", async () => {
    vi.mocked(api.accounting.entriesFor).mockRejectedValue(
      new Error("one account refused"),
    );
    renderPage();
    const cash = await screen.findByRole("button", {
      name: "Cash: $1,000",
    });
    expect(accountingApi.balanceSheet).toHaveBeenCalledTimes(1);

    fireEvent.click(cash);

    const dialog = await screen.findByRole("dialog");
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("Could not load the entries.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("reads one day once and writes nothing", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    renderPage(`/accounting/balance-sheet?day=${stops[6]}`);

    await waitFor(() =>
      expect(accountingApi.balanceSheet).toHaveBeenCalledTimes(1),
    );
    expect(accountingApi.balanceSheet).toHaveBeenCalledWith(stops[6]);
    // The page reaches the API through its two reads, and neither of them
    // writes: nothing here posts, changes or deletes anything.
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("holds the fixtures' own arithmetic", () => {
    expect(BALANCED.left.reduce((sum, row) => sum + row.balance_cents, 0)).toBe(
      BALANCED.left_total_cents,
    );
    expect(
      BALANCED.right.reduce((sum, row) => sum + row.balance_cents, 0),
    ).toBe(BALANCED.right_total_cents);
    expect(BALANCED.left_total_cents).toBe(BALANCED.right_total_cents);
    expect(BALANCED.left_total_cents - DIFFERING.right_total_cents).toBe(
      DIFFERING.difference_cents,
    );
    expect(LOSS.left_total_cents).toBe(LOSS.right_total_cents);
    expect(figureAccounts("profit")).toHaveLength(7);
    expect(stops).toHaveLength(12);
  });
});
