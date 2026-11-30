import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accountingApi } from "../api/accounting";
import type { JournalEntry } from "../api/accounting";
import AccountingPanel, { type AccountingSource } from "./AccountingPanel";

vi.mock("../api/accounting", () => ({
  accountingApi: { entries: vi.fn() },
}));

/** The invoice's issue entry: three lines, two columns, totals equal. */
const issue: JournalEntry = {
  entry_id: 12,
  entry_date: "2026-11-01",
  event: "issue_invoice",
  record_kind: "invoice",
  record_id: 4,
  reverses_entry_id: null,
  reversed_by: null,
  created_by: "alex@brightloop.example",
  debit_total_cents: 108_875,
  credit_total_cents: 108_875,
  description: "INV-0007 · Northwind Traders",
  document_number: "INV-0007",
  record_label: "INV-0007",
  record_path: "/money/invoices/4",
  lines: [
    {
      account: "receivable",
      debit_cents: 108_875,
      credit_cents: null,
      running_balance_cents: null,
    },
    {
      account: "revenue",
      debit_cents: null,
      credit_cents: 100_000,
      running_balance_cents: null,
    },
    {
      account: "tax_payable",
      debit_cents: null,
      credit_cents: 8_875,
      running_balance_cents: null,
    },
  ],
};

function entryWith(overrides: Partial<JournalEntry>): JournalEntry {
  return { ...issue, ...overrides, lines: overrides.lines ?? issue.lines };
}

const payment: JournalEntry = entryWith({
  entry_id: 13,
  entry_date: "2026-11-05",
  event: "record_payment",
  record_kind: "payment",
  record_id: 9,
  debit_total_cents: 40_000,
  credit_total_cents: 40_000,
  description: "TRF-9 · INV-0007 · Northwind Traders",
  document_number: "TRF-9",
  record_label: "Payment on INV-0007",
  record_path: "/money/invoices/4",
  lines: [
    {
      account: "cash",
      debit_cents: 40_000,
      credit_cents: null,
      running_balance_cents: null,
    },
    {
      account: "receivable",
      debit_cents: null,
      credit_cents: 40_000,
      running_balance_cents: null,
    },
  ],
});

function renderPanel(sources: AccountingSource[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AccountingPanel sources={sources} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AccountingPanel", () => {
  it("shows an entry's lines in two columns with its totals equal at the foot", async () => {
    vi.mocked(accountingApi.entries).mockResolvedValue({
      entries: [issue],
      has_more: false,
    });

    renderPanel([{ kind: "invoice", id: 4 }]);

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");
    // Header, three lines, then the totals.
    expect(rows).toHaveLength(5);
    const debit = within(rows[1]).getAllByRole("cell");
    expect(debit[0].textContent).toBe("Receivable");
    expect(debit[1].textContent).toBe("$1,088.75");
    // The credit side of a debit line says nothing rather than $0.00.
    expect(debit[2].textContent).toBe("—");
    expect(within(rows[2]).getAllByRole("cell")[2].textContent).toBe(
      "$1,000.00",
    );

    const foot = within(table).getByRole("rowheader", { name: "Total" });
    expect(foot.closest("tr")?.textContent).toBe("Total$1,088.75$1,088.75");
    expect(issue.debit_total_cents).toBe(issue.credit_total_cents);
  });

  it("marks a reversal as cancelling its entry, and the cancelled one as reversed", async () => {
    vi.mocked(accountingApi.entries).mockImplementation((params = {}) =>
      Promise.resolve(
        params.record_kind === "invoice"
          ? {
              entries: [
                entryWith({
                  entry_id: 14,
                  reverses_entry_id: 12,
                  event: "void_invoice",
                }),
              ],
              has_more: false,
            }
          : {
              entries: [
                entryWith({
                  entry_id: 12,
                  reversed_by: 14,
                  event: "issue_invoice",
                }),
              ],
              has_more: false,
            },
      ),
    );

    renderPanel([
      { kind: "invoice", id: 4 },
      { kind: "payment", id: 9 },
    ]);

    expect(await screen.findByText("Reversal of entry 12")).toBeTruthy();
    expect(screen.getByText("Reversed")).toBeTruthy();
    // Both marks are read from the entry, never guessed from the event.
    expect(screen.queryByText("Void invoice")).toBeNull();
  });

  it("links each account to its ledger and the record to its path", async () => {
    vi.mocked(accountingApi.entries).mockResolvedValue({
      entries: [issue, payment],
      has_more: false,
    });

    renderPanel([{ kind: "invoice", id: 4 }]);

    expect(
      await screen.findByRole("link", { name: "Payment on INV-0007" }),
    ).toBeTruthy();
    const receivable = screen.getAllByRole("link", { name: "Receivable" });
    expect(receivable[0].getAttribute("href")).toBe(
      "/accounting/ledger/receivable",
    );
    expect(
      screen.getByRole("link", { name: "Tax payable" }).getAttribute("href"),
    ).toBe("/accounting/ledger/tax_payable");
    expect(
      screen.getByRole("link", { name: "INV-0007" }).getAttribute("href"),
    ).toBe("/money/invoices/4");
    expect(
      screen
        .getByRole("link", { name: "Payment on INV-0007" })
        .getAttribute("href"),
    ).toBe("/money/invoices/4");
    expect(screen.getByText("INV-0007 · Northwind Traders")).toBeTruthy();
    expect(screen.getAllByText("alex@brightloop.example")).toHaveLength(2);
  });

  it("offers no control that could change an entry", async () => {
    vi.mocked(accountingApi.entries).mockResolvedValue({
      entries: [issue],
      has_more: false,
    });

    const { container } = renderPanel([{ kind: "invoice", id: 4 }]);

    await screen.findByRole("table");
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("input, select, textarea")).toBeNull();
  });

  it("reads one source at a time, under the payment's own heading", async () => {
    vi.mocked(accountingApi.entries).mockImplementation((params = {}) =>
      Promise.resolve(
        params.record_kind === "invoice"
          ? { entries: [issue], has_more: false }
          : { entries: [payment], has_more: false },
      ),
    );

    renderPanel([
      { kind: "invoice", id: 4 },
      { kind: "payment", id: 9, heading: "Payment of $400.00 on Nov 5, 2026" },
    ]);

    expect(
      await screen.findByRole("heading", {
        name: "Payment of $400.00 on Nov 5, 2026",
      }),
    ).toBeTruthy();
    expect(accountingApi.entries).toHaveBeenCalledWith({
      record_kind: "invoice",
      record_id: 4,
    });
    expect(accountingApi.entries).toHaveBeenCalledWith({
      record_kind: "payment",
      record_id: 9,
    });
    expect(
      await screen.findByText("TRF-9 · INV-0007 · Northwind Traders"),
    ).toBeTruthy();
  });

  it("says so plainly when a record made no entries", async () => {
    vi.mocked(accountingApi.entries).mockResolvedValue({
      entries: [],
      has_more: false,
    });

    renderPanel([{ kind: "invoice", id: 8 }]);

    expect(await screen.findByText("No entries yet.")).toBeTruthy();
  });
});
