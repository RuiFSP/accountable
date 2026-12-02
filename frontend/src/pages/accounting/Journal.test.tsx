import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EntriesPage, JournalEntry } from "../../api/accounting";
import Journal from "./Journal";

const lines = (account: string) => [
  {
    account,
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
];

const newer: JournalEntry = {
  entry_id: 21,
  entry_date: "2026-11-20",
  event: "add_bill",
  record_kind: "bill",
  record_id: 4,
  reverses_entry_id: null,
  reversed_by: null,
  created_by: "alex@brightloop.example",
  debit_total_cents: 52_920,
  credit_total_cents: 52_920,
  description: "VS-2026-04 · Vantage Software",
  document_number: "VS-2026-04",
  record_label: "VS-2026-04",
  record_path: "/money/bills/4",
  lines: lines("expense_software"),
};

const older: JournalEntry = {
  ...newer,
  entry_id: 7,
  entry_date: "2026-10-02",
  description: "INV-0003 · Northwind Traders",
  document_number: "INV-0003",
  record_label: "INV-0003",
  record_path: "/money/invoices/3",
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
  debit_total_cents: 108_875,
  credit_total_cents: 108_875,
};

function reply(page: EntriesPage) {
  return { ok: true, json: async () => page };
}

function renderJournal(entry = "/accounting/journal") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [{ path: "/accounting/journal", element: <Journal /> }],
    { initialEntries: [entry] },
  );
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  // The router is how a second query string arrives at one mounted route.
  return { ...view, router };
}

/** The descriptions on screen, in the order the page shows them. */
function descriptions(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll(".entry-description")).map(
    (node) => node.textContent ?? "",
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("the Journal", () => {
  it("takes its account, dates and search from the URL", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    renderJournal(
      "/accounting/journal?account=cash&from=2026-01-01&to=2026-01-31&q=northwind",
    );

    await waitFor(() =>
      expect(mocked).toHaveBeenCalledWith(
        "/api/accounting/entries?account=cash&from=2026-01-01&to=2026-01-31&q=northwind&limit=50&offset=0",
        { headers: { Accept: "application/json" } },
      ),
    );
    // The controls read the same place, so what is on screen is the URL.
    expect(
      (screen.getByRole("combobox", { name: "Account" }) as HTMLSelectElement)
        .value,
    ).toBe("cash");
    expect(
      (screen.getByLabelText("Search entries") as HTMLInputElement).value,
    ).toBe("northwind");
  });

  it("re-runs the read when the same route is given another query string", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    const { router } = renderJournal("/accounting/journal?account=cash");
    await waitFor(() =>
      expect(mocked).toHaveBeenCalledWith(
        expect.stringContaining("account=cash"),
        expect.anything(),
      ),
    );

    await act(async () => {
      await router.navigate("/accounting/journal?account=payable");
    });

    await waitFor(() =>
      expect(mocked).toHaveBeenCalledWith(
        expect.stringContaining("account=payable"),
        expect.anything(),
      ),
    );
    expect(mocked).toHaveBeenCalledTimes(2);
    expect(
      (screen.getByRole("combobox", { name: "Account" }) as HTMLSelectElement)
        .value,
    ).toBe("payable");
  });

  it("writes a chosen filter into the query string", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    renderJournal();
    await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByRole("combobox", { name: "Account" }), {
      target: { value: "payable" },
    });

    await waitFor(() =>
      expect(mocked).toHaveBeenLastCalledWith(
        "/api/accounting/entries?account=payable&limit=50&offset=0",
        { headers: { Accept: "application/json" } },
      ),
    );
  });

  it("keeps both when two filters change before the page re-renders", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    const { router } = renderJournal("/accounting/journal?account=receivable");
    await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));

    // Both changes in one tick, the way two filter controls used in quick
    // succession reach the page: the second must not be built from the copy of
    // the query string the first one started from, or it drops what the first
    // wrote and brings back the account this one just cleared.
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Account" }), {
        target: { value: "" },
      });
      fireEvent.change(screen.getByLabelText("From"), {
        target: { value: "2026-11-01" },
      });
    });

    await waitFor(() =>
      expect(router.state.location.search).toBe("?from=2026-11-01"),
    );
  });

  it("shows the entries newest first, as the reply sends them", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [newer, older], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    const { container } = renderJournal();

    await waitFor(() =>
      expect(descriptions(container)).toEqual([
        "VS-2026-04 · Vantage Software",
        "INV-0003 · Northwind Traders",
      ]),
    );
    expect(screen.getByRole("link", { name: "VS-2026-04" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("appends the next page behind Load more without repeating a row", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValueOnce(reply({ entries: [newer], has_more: true }))
      .mockResolvedValueOnce(reply({ entries: [older], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    const { container } = renderJournal();
    expect(
      await screen.findByText("VS-2026-04 · Vantage Software"),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() =>
      expect(descriptions(container)).toEqual([
        "VS-2026-04 · Vantage Software",
        "INV-0003 · Northwind Traders",
      ]),
    );
    expect(mocked).toHaveBeenNthCalledWith(
      2,
      "/api/accounting/entries?limit=50&offset=50",
      { headers: { Accept: "application/json" } },
    );
    // Each entry once, not once per page.
    expect(screen.getAllByText("VS-2026-04 · Vantage Software")).toHaveLength(
      1,
    );
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("says so plainly when a filter finds nothing", async () => {
    const mocked = vi
      .fn()
      .mockResolvedValue(reply({ entries: [], has_more: false }));
    vi.stubGlobal("fetch", mocked);

    renderJournal("/accounting/journal?q=nothing-like-this");

    expect(await screen.findByText("No entries match.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("shows the server's sentence when a read is refused", async () => {
    // The route's own refusal — a backwards date range here — is the reason
    // the read failed, and the page shows it rather than hiding it behind a
    // generic line (the way Ledger.tsx does).
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          detail: "The from date must be on or before the to date.",
        }),
      }),
    );

    renderJournal("/accounting/journal?from=2026-05-01&to=2026-04-01");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "The from date must be on or before the to date.",
    );
  });

  it("keeps the generic line when the failure carries no message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("the network went"));

    renderJournal();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load entries.");
  });
});
