import { afterEach, describe, expect, it, vi } from "vitest";

import { accountingApi, PAGE_SIZE } from "./accounting";

afterEach(() => {
  vi.unstubAllGlobals();
});

function fetchMock(reply: unknown = { entries: [], has_more: false }) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => reply,
  });
}

describe("accounting api", () => {
  it("reads every entry when nothing is asked for", async () => {
    const mocked = fetchMock();
    vi.stubGlobal("fetch", mocked);

    const reply = await accountingApi.entries();

    expect(mocked).toHaveBeenCalledWith("/api/accounting/entries", {
      headers: { Accept: "application/json" },
    });
    expect(reply).toEqual({ entries: [], has_more: false });
  });

  it("asks the Journal for its four filters and its page", async () => {
    const mocked = fetchMock();
    vi.stubGlobal("fetch", mocked);

    await accountingApi.entries({
      account: "cash",
      from: "2026-01-01",
      to: "2026-01-31",
      q: "northwind",
      limit: PAGE_SIZE,
      offset: PAGE_SIZE,
    });

    expect(mocked).toHaveBeenCalledWith(
      "/api/accounting/entries?account=cash&from=2026-01-01&to=2026-01-31&q=northwind&limit=50&offset=50",
      { headers: { Accept: "application/json" } },
    );
  });

  it("asks a panel for one record's entries, and a ledger for its order", async () => {
    const mocked = fetchMock();
    vi.stubGlobal("fetch", mocked);

    await accountingApi.entries({ record_kind: "payment", record_id: 9 });
    await accountingApi.entries({
      account: "receivable",
      limit: PAGE_SIZE,
      order: "old",
    });

    expect(mocked).toHaveBeenNthCalledWith(
      1,
      "/api/accounting/entries?record_kind=payment&record_id=9",
      { headers: { Accept: "application/json" } },
    );
    expect(mocked).toHaveBeenNthCalledWith(
      2,
      "/api/accounting/entries?account=receivable&limit=50&order=old",
      { headers: { Accept: "application/json" } },
    );
  });

  it("drops an empty filter and keeps the page's own numbers", async () => {
    const mocked = fetchMock();
    vi.stubGlobal("fetch", mocked);

    await accountingApi.entries({ account: "cash", q: "", offset: 0 });

    expect(mocked).toHaveBeenCalledWith(
      "/api/accounting/entries?account=cash&offset=0",
      { headers: { Accept: "application/json" } },
    );
  });

  it("asks the ledger's chart for one account's months", async () => {
    const mocked = fetchMock({ account: "cash", from: "", to: "", months: [] });
    vi.stubGlobal("fetch", mocked);

    await accountingApi.months("cash");
    await accountingApi.months("cash", "2026-01-01", "2026-12-31");

    expect(mocked).toHaveBeenNthCalledWith(
      1,
      "/api/accounting/months?account=cash",
      { headers: { Accept: "application/json" } },
    );
    expect(mocked).toHaveBeenNthCalledWith(
      2,
      "/api/accounting/months?account=cash&from=2026-01-01&to=2026-12-31",
      { headers: { Accept: "application/json" } },
    );
  });

  it("asks for the aged balances of one side on one chosen day", async () => {
    const mocked = fetchMock({
      side: "suppliers",
      day: "2026-06-15",
      rows: [],
      totals: { buckets: [], total_cents: 0 },
    });
    vi.stubGlobal("fetch", mocked);

    const reply = await accountingApi.agedBalances("suppliers", "2026-06-15");

    expect(mocked).toHaveBeenCalledWith(
      "/api/accounting/aged-balances?side=suppliers&day=2026-06-15",
      { headers: { Accept: "application/json" } },
    );
    expect(reply.totals.total_cents).toBe(0);
    await accountingApi.agedBalances("customers", "2026-06-14");
    expect(mocked).toHaveBeenNthCalledWith(
      2,
      "/api/accounting/aged-balances?side=customers&day=2026-06-14",
      { headers: { Accept: "application/json" } },
    );
  });

  it("asks for the balance sheet on one chosen day", async () => {
    const mocked = fetchMock({
      day: "2026-06-15",
      left: [{ account: "cash", balance_cents: 1_000 }],
      right: [{ account: "profit", balance_cents: 1_000 }],
      left_total_cents: 1_000,
      right_total_cents: 1_000,
      difference_cents: 0,
    });
    vi.stubGlobal("fetch", mocked);

    const reply = await accountingApi.balanceSheet("2026-06-15");

    expect(mocked).toHaveBeenCalledWith(
      "/api/accounting/balance-sheet?day=2026-06-15",
      { headers: { Accept: "application/json" } },
    );
    expect(reply.day).toBe("2026-06-15");
    expect(reply.difference_cents).toBe(0);
    await accountingApi.balanceSheet("2026-05-31");
    expect(mocked).toHaveBeenNthCalledWith(
      2,
      "/api/accounting/balance-sheet?day=2026-05-31",
      { headers: { Accept: "application/json" } },
    );
  });
});
