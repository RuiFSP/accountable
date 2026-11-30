import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accountingApi } from "../../api/accounting";
import type { JournalEntry, MonthsReply } from "../../api/accounting";
import Ledger from "./Ledger";

vi.mock("../../api/accounting", () => ({
  accountingApi: { entries: vi.fn(), months: vi.fn() },
  PAGE_SIZE: 50,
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

const months: MonthsReply = {
  account: "cash",
  from: "2026-01-01",
  to: "2026-12-31",
  months: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, "0")}`,
    debit_cents: 0,
    credit_cents: 0,
    balance_cents: 100_000 + index * 10_000,
  })),
};

/** One entry on Cash, with another account's line beside it. */
function cashEntry(
  entryId: number,
  entryDate: string,
  debit: number | null,
  credit: number | null,
  running: number,
): JournalEntry {
  return {
    entry_id: entryId,
    entry_date: entryDate,
    event: debit ? "record_payment" : "pay_bill",
    record_kind: "bill",
    record_id: 4,
    reverses_entry_id: null,
    reversed_by: null,
    created_by: "alex@brightloop.example",
    debit_total_cents: debit ?? credit ?? 0,
    credit_total_cents: debit ?? credit ?? 0,
    description: "VS-2026-04 · Vantage Software",
    document_number: "VS-2026-04",
    record_label: "VS-2026-04",
    record_path: "/money/bills/4",
    lines: [
      {
        account: "cash",
        debit_cents: debit,
        credit_cents: credit,
        running_balance_cents: running,
      },
      {
        account: "payable",
        debit_cents: credit,
        credit_cents: debit,
        running_balance_cents: null,
      },
    ],
  };
}

function renderLedger(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/accounting/ledger/:account" element={<Ledger />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The dates the ledger's rows show, in the order they are on the page. */
function dates(): string[] {
  return Array.from(
    document.querySelectorAll(".ledger-lines tbody td:first-child"),
  ).map((cell) => cell.textContent ?? "");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});

describe("the ledger", () => {
  it("asks for the account's months and draws them on the brand's tokens", async () => {
    vi.mocked(accountingApi.months).mockResolvedValue(months);
    vi.mocked(accountingApi.entries).mockResolvedValue({
      entries: [],
      has_more: false,
    });

    const { container } = renderLedger("/accounting/ledger/cash");

    expect(
      await screen.findByRole("heading", { name: "Cash ledger" }),
    ).toBeTruthy();
    expect(accountingApi.months).toHaveBeenCalledWith("cash");
    expect(await screen.findByText("No lines yet.")).toBeTruthy();

    // One line, on the dashboard's single-series colour and nothing else.
    const line = await waitFor(() => {
      const found = container.querySelector(".recharts-line path");
      expect(found).toBeTruthy();
      return found as Element;
    });
    expect(line.getAttribute("stroke")).toBe("var(--color-sea-green)");
    expect(container.querySelectorAll(".recharts-line path")).toHaveLength(1);

    // The dashboard's tooltip, announced, on the tokens rather than raw ones.
    const wrapper = container.querySelector(".recharts-wrapper");
    fireEvent.mouseMove(wrapper as Element, { clientX: 300, clientY: 150 });
    const tooltip = await waitFor(() => {
      const found = container.querySelector(".recharts-default-tooltip");
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    expect(tooltip.getAttribute("role")).toBe("status");
    expect(tooltip.getAttribute("aria-live")).toBe("assertive");
    expect(tooltip.getAttribute("style")).toContain("var(--color-panel)");
    expect(tooltip.getAttribute("style")).toContain("var(--color-ink)");
    expect(tooltip.textContent).toContain("Balance:");
    // The month it stands on, in the dashboard's own short label.
    expect(tooltip.textContent).toMatch(/[A-Z][a-z]{2}/);
  });

  it("lists the account's lines oldest first with their running balance", async () => {
    vi.mocked(accountingApi.months).mockResolvedValue(months);
    vi.mocked(accountingApi.entries)
      .mockResolvedValueOnce({
        entries: [cashEntry(9, "2026-01-10", 40_000, null, 40_000)],
        has_more: true,
      })
      .mockResolvedValueOnce({
        entries: [cashEntry(12, "2026-02-02", null, 52_920, -12_920)],
        has_more: false,
      });

    renderLedger("/accounting/ledger/cash");

    const first = (await screen.findByText("Jan 10, 2026")).closest(
      "tr",
    ) as HTMLElement;
    const firstCells = within(first).getAllByRole("cell");
    expect(firstCells[3].textContent).toBe("$400.00");
    expect(firstCells[5].textContent).toBe("$400.00");

    // Another account's line beside it on the entry is not the ledger's.
    expect(screen.queryByText("Payable")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    const second = (await screen.findByText("Feb 2, 2026")).closest(
      "tr",
    ) as HTMLElement;
    const secondCells = within(second).getAllByRole("cell");
    expect(secondCells[4].textContent).toBe("$529.20");
    expect(secondCells[5].textContent).toBe("-$129.20");
    expect(dates()).toEqual(["Jan 10, 2026", "Feb 2, 2026"]);
    expect(accountingApi.entries).toHaveBeenNthCalledWith(2, {
      account: "cash",
      order: "old",
      limit: 50,
      offset: 50,
    });
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    // The record behind each line links out the way the Journal's do.
    const records = screen.getAllByRole("link", { name: "VS-2026-04" });
    expect(records[0].getAttribute("href")).toBe("/money/bills/4");
  });

  it("shows the server's sentence for a key the chart doesn't hold", async () => {
    vi.mocked(accountingApi.months).mockRejectedValue(
      new Error('Unknown account "bank".'),
    );
    vi.mocked(accountingApi.entries).mockRejectedValue(
      new Error('Unknown account "bank".'),
    );

    renderLedger("/accounting/ledger/bank");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe('Unknown account "bank".');
    // The key itself never reaches the screen as a heading or a name.
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText("bank")).toBeNull();
  });
});
