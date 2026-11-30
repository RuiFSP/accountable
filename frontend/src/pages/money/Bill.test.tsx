import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { JournalEntry } from "../../api/accounting";
import { accountingApi } from "../../api/accounting";
import { api, type Bill } from "../../api/client";
import BillPage from "./Bill";

vi.mock("../../api/client", () => ({
  api: { bills: { get: vi.fn() } },
}));

vi.mock("../../api/accounting", () => ({
  accountingApi: { entries: vi.fn() },
}));

const bill: Bill = {
  id: 9,
  organization_id: 11,
  organization_name: "Vantage Software",
  bill_number: "VS-2026-09",
  bill_date: "2026-01-20",
  due_date: "2026-02-19",
  category: "Software",
  amount_cents: 49_000,
  tax_cents: 3_920,
  total_cents: 52_920,
  notes: "Monthly platform subscription.",
  paid_date: "2026-02-02",
  status: "paid",
  created_by: "alex@brightloop.example",
  updated_by: "priya@brightloop.example",
};

const entry: JournalEntry = {
  entry_id: 31,
  entry_date: "2026-01-20",
  event: "add_bill",
  record_kind: "bill",
  record_id: 9,
  reverses_entry_id: null,
  reversed_by: null,
  created_by: "alex@brightloop.example",
  debit_total_cents: 52_920,
  credit_total_cents: 52_920,
  description: "VS-2026-09 · Vantage Software",
  document_number: "VS-2026-09",
  record_label: "VS-2026-09",
  record_path: "/money/bills/9",
  lines: [
    {
      account: "expense_software",
      debit_cents: 52_920,
      credit_cents: null,
      running_balance_cents: null,
    },
    {
      account: "payable",
      debit_cents: null,
      credit_cents: 52_920,
      running_balance_cents: null,
    },
  ],
};

function renderBill(id: number) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/money/bills/${id}`]}>
        <Routes>
          <Route path="/money/bills/:id" element={<BillPage />} />
          <Route path="/money/bills" element={<p>Bill list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The page's two panels: what the bill is, then what it posted. */
function panels(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll("section.panel"),
  ) as HTMLElement[];
}

/** The Accounting panel, the second one down. */
function accounting(): HTMLElement {
  const panel = panels()[1];
  if (!panel) {
    throw new Error("The Accounting panel is missing.");
  }
  return panel;
}

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.bills.get).mockResolvedValue(bill);
  vi.mocked(accountingApi.entries).mockResolvedValue({
    entries: [entry],
    has_more: false,
  });
});

describe("the bill page", () => {
  it("shows the bill, its dates and amounts, and both attribution lines", async () => {
    renderBill(9);

    expect(
      await screen.findByRole("heading", { name: "VS-2026-09" }),
    ).toBeTruthy();
    expect(document.querySelector(".page-title .badge")?.textContent).toBe(
      "Paid",
    );
    expect(
      screen
        .getByRole("link", { name: "Vantage Software" })
        .getAttribute("href"),
    ).toBe("/organizations/11");

    const [details] = panels();
    const grid = within(details);
    expect(grid.getByText("Jan 20, 2026")).toBeTruthy();
    expect(grid.getByText("Feb 19, 2026")).toBeTruthy();
    expect(grid.getByText("Software")).toBeTruthy();
    expect(grid.getByText("$490")).toBeTruthy();
    expect(grid.getByText("$39.20")).toBeTruthy();
    expect(grid.getByText("$529.20")).toBeTruthy();
    expect(grid.getByText("Feb 2, 2026")).toBeTruthy();
    expect(grid.getByText("Monthly platform subscription.")).toBeTruthy();
    expect(grid.getByText("Added by")).toBeTruthy();
    expect(grid.getByText("alex@brightloop.example")).toBeTruthy();
    expect(grid.getByText("Last changed by")).toBeTruthy();
    expect(grid.getByText("priya@brightloop.example")).toBeTruthy();
  });

  it("shows exactly the entries the bill made in its Accounting panel", async () => {
    vi.mocked(api.bills.get).mockResolvedValue(bill);
    renderBill(9);

    expect(
      await screen.findByRole("heading", { name: "Accounting" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(accounting().querySelector(".entry")).toBeTruthy(),
    );
    expect(api.bills.get).toHaveBeenCalledWith(9);

    const panel = accounting();
    expect(
      within(panel)
        .getByRole("link", { name: "Software" })
        .getAttribute("href"),
    ).toBe("/accounting/ledger/expense_software");
    expect(
      within(panel).getByText("VS-2026-09 · Vantage Software"),
    ).toBeTruthy();
    // The line's debit and the foot's two totals, equal to the cent.
    const foot = within(panel)
      .getByRole("rowheader", { name: "Total" })
      .closest("tr");
    expect(foot?.textContent).toBe("Total$529.20$529.20");
  });

  it("shows the server's message for an id that isn't there", async () => {
    vi.mocked(api.bills.get).mockRejectedValue(new Error("Bill not found"));

    renderBill(999_999);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Bill not found");
    expect(await screen.findByRole("link", { name: "← Bills" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Accounting" })).toBeNull();
  });
});
