import { afterEach, describe, expect, it, vi } from "vitest";

import {
  api,
  type ActivityInput,
  type BillInput,
  type CompanySettingsInput,
  type ContactInput,
  type DealInput,
  type OrganizationInput,
  type ProductInput,
  type SearchResult,
} from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(json: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => json,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const organization: OrganizationInput = {
  name: "Northwind Traders",
  website: null,
  industry: "Retail",
  notes: null,
  billing_address: null,
};

const contact: ContactInput = {
  name: "Ana Silva",
  email: null,
  phone: null,
  job_title: null,
  organization_id: 7,
  status: "customer",
};

const deal: DealInput = {
  name: "Store rollout",
  organization_id: 7,
  contact_id: 1,
  stage: "New",
  value_cents: 100_000,
  probability: 10,
  close_date: "2027-01-01",
  position: null,
};

const activity: ActivityInput = {
  type: "call",
  contact_id: 1,
  deal_id: null,
  description: "Call with Ana",
  happened_at: "2026-11-10T09:00:00",
  follow_up_date: null,
  done: true,
};

const settings: CompanySettingsInput = {
  name: "Brightloop",
  address: "1 Brightloop Plaza, Floor 12, New York, NY 10004",
  email: "hello@brightloop.example",
  phone: "+1 555 0100",
  tax_label: "Sales tax",
  tax_rate_thousandths: 8875,
  payment_terms_days: 30,
  quote_prefix: "QT-",
  invoice_prefix: "INV-",
  invoice_design: "classic",
  accent_color: "#073B4C",
  opening_balance_cents: null,
  opening_balance_date: null,
  copilot_model: "openrouter/free",
};

const product: ProductInput = {
  name: "Priority support",
  description: null,
  price_cents: 14_950,
};

const bill: BillInput = {
  organization_id: 7,
  bill_number: "VS-2026-01",
  bill_date: "2026-01-05",
  due_date: null,
  category: "Software",
  amount_cents: 24_900,
  tax_cents: 1_992,
  notes: null,
};

const jsonHeaders = {
  Accept: "application/json",
  "Content-Type": "application/json",
};

describe("api client writes", () => {
  it("creates an organization with POST", async () => {
    const fetchMock = stubFetch({ id: 7, ...organization });

    const created = await api.organizations.create(organization);

    expect(fetchMock).toHaveBeenCalledWith("/api/organizations", {
      method: "POST",
      body: JSON.stringify(organization),
      headers: jsonHeaders,
    });
    expect(created.id).toBe(7);
  });

  it("updates an organization with PUT", async () => {
    const fetchMock = stubFetch({ id: 7, ...organization });

    const updated = await api.organizations.update(7, organization);

    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/7", {
      method: "PUT",
      body: JSON.stringify(organization),
      headers: jsonHeaders,
    });
    expect(updated.id).toBe(7);
  });

  it("deletes an organization with DELETE and no content type", async () => {
    const fetchMock = stubFetch({ contacts: [], deals: [] });

    const result = await api.organizations.remove(7);

    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/7", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    expect(result).toEqual({ contacts: [], deals: [] });
  });

  it("updates a contact with PUT", async () => {
    const fetchMock = stubFetch({ id: 1, ...contact });

    await api.contacts.update(1, contact);

    expect(fetchMock).toHaveBeenCalledWith("/api/contacts/1", {
      method: "PUT",
      body: JSON.stringify(contact),
      headers: jsonHeaders,
    });
  });

  it("deletes a contact with DELETE", async () => {
    const fetchMock = stubFetch({ activities: ["Call with Ana"] });

    const result = await api.contacts.remove(1);

    expect(fetchMock).toHaveBeenCalledWith("/api/contacts/1", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    expect(result).toEqual({ activities: ["Call with Ana"] });
  });

  it("creates a deal with POST", async () => {
    const fetchMock = stubFetch({ id: 9, ...deal });

    const created = await api.deals.create(deal);

    expect(fetchMock).toHaveBeenCalledWith("/api/deals", {
      method: "POST",
      body: JSON.stringify(deal),
      headers: jsonHeaders,
    });
    expect(created.id).toBe(9);
  });

  it("updates a deal with PUT", async () => {
    const fetchMock = stubFetch({ id: 9, ...deal });

    await api.deals.update(9, deal);

    expect(fetchMock).toHaveBeenCalledWith("/api/deals/9", {
      method: "PUT",
      body: JSON.stringify(deal),
      headers: jsonHeaders,
    });
  });

  it("moves a deal to a new stage with POST", async () => {
    const answer = {
      deal: { ...deal, id: 9, stage: "Won", position: 0 },
      totals: {
        board: { value_cents: 100_000, expected_cents: 100_000, count: 1 },
        columns: {},
      },
    };
    const fetchMock = stubFetch(answer);

    const result = await api.deals.move(9, { stage: "Won", position: 0 });

    expect(fetchMock).toHaveBeenCalledWith("/api/deals/9/stage", {
      method: "POST",
      body: JSON.stringify({ stage: "Won", position: 0 }),
      headers: jsonHeaders,
    });
    expect(result).toEqual(answer);
  });

  it("deletes a deal with DELETE", async () => {
    const fetchMock = stubFetch({ activities: ["Rollout note"] });

    await api.deals.remove(9);

    expect(fetchMock).toHaveBeenCalledWith("/api/deals/9", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
  });

  it("fetches the dashboard with a plain GET", async () => {
    const fetchMock = stubFetch({ won: {}, pipeline: {}, funnel: {} });

    await api.dashboard.get();

    expect(fetchMock).toHaveBeenCalledWith("/api/dashboard", {
      headers: { Accept: "application/json" },
    });
  });

  it("fetches the company settings with a plain GET", async () => {
    const fetchMock = stubFetch({
      id: 1,
      ...settings,
      updated_by: "priya@brightloop.example",
      updated_at: "2026-11-22T09:30:00+00:00",
    });

    const reply = await api.settings.get();

    expect(fetchMock).toHaveBeenCalledWith("/api/settings", {
      headers: { Accept: "application/json" },
    });
    expect(reply.id).toBe(1);
    expect(reply.tax_rate_thousandths).toBe(8875);
    expect(reply.updated_by).toBe("priya@brightloop.example");
  });

  it("saves the company settings with PUT and the JSON body", async () => {
    const fetchMock = stubFetch({
      id: 1,
      ...settings,
      updated_by: "alex@brightloop.example",
      updated_at: "2026-11-23T12:00:00+00:00",
    });

    const reply = await api.settings.save(settings);

    expect(fetchMock).toHaveBeenCalledWith("/api/settings", {
      method: "PUT",
      body: JSON.stringify(settings),
      headers: jsonHeaders,
    });
    expect(reply.updated_at).toBe("2026-11-23T12:00:00+00:00");
  });

  it("creates an activity with POST", async () => {
    const fetchMock = stubFetch({ id: 4, ...activity });

    await api.activities.create(activity);

    expect(fetchMock).toHaveBeenCalledWith("/api/activities", {
      method: "POST",
      body: JSON.stringify(activity),
      headers: jsonHeaders,
    });
  });

  it("updates an activity, marking it done, with PUT", async () => {
    const fetchMock = stubFetch({ id: 4, ...activity });

    await api.activities.update(4, activity);

    expect(fetchMock).toHaveBeenCalledWith("/api/activities/4", {
      method: "PUT",
      body: JSON.stringify(activity),
      headers: jsonHeaders,
    });
  });

  it("deletes an activity with DELETE", async () => {
    const fetchMock = stubFetch({});

    await api.activities.remove(4);

    expect(fetchMock).toHaveBeenCalledWith("/api/activities/4", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
  });

  it("lists active products by default", async () => {
    const fetchMock = stubFetch([{ id: 3, ...product, active: true }]);

    await api.products.list();

    expect(fetchMock).toHaveBeenCalledWith("/api/products", {
      headers: { Accept: "application/json" },
    });
  });

  it("asks for archived products when told to", async () => {
    const fetchMock = stubFetch([]);

    await api.products.list(true);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/products?include_archived=true",
      { headers: { Accept: "application/json" } },
    );
  });

  it("creates a product with POST", async () => {
    const fetchMock = stubFetch({ id: 3, ...product, active: true });

    const created = await api.products.create(product);

    expect(fetchMock).toHaveBeenCalledWith("/api/products", {
      method: "POST",
      body: JSON.stringify(product),
      headers: jsonHeaders,
    });
    expect(created.id).toBe(3);
  });

  it("updates a product with PUT", async () => {
    const fetchMock = stubFetch({ id: 3, ...product, active: true });

    await api.products.update(3, product);

    expect(fetchMock).toHaveBeenCalledWith("/api/products/3", {
      method: "PUT",
      body: JSON.stringify(product),
      headers: jsonHeaders,
    });
  });

  it("archives a product with POST and no body", async () => {
    const fetchMock = stubFetch({ id: 3, ...product, active: false });

    await api.products.archive(3);

    expect(fetchMock).toHaveBeenCalledWith("/api/products/3/archive", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  });

  it("restores a product with POST and no body", async () => {
    const fetchMock = stubFetch({ id: 3, ...product, active: true });

    await api.products.restore(3);

    expect(fetchMock).toHaveBeenCalledWith("/api/products/3/restore", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  });

  it("reads a field error from the backend's validation list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({
          detail: [
            {
              loc: ["body", "lines", 2, "quantity"],
              msg: "Enter a whole number from 1 to 1,000,000",
            },
          ],
        }),
      }),
    );

    await expect(api.deals.list()).rejects.toThrow(
      "lines.2.quantity: Enter a whole number from 1 to 1,000,000",
    );
  });

  it("falls back to the status when the detail has no message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({ detail: [{}] }),
      }),
    );

    await expect(api.deals.list()).rejects.toThrow(
      "/api/deals failed with status 422",
    );
  });
});

describe("api client bills", () => {
  it("lists bills with its query on the query string", async () => {
    const fetchMock = stubFetch([]);

    await api.bills.list("vantage", "unpaid", 7);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/bills?q=vantage&status=unpaid&organization_id=7",
      { headers: { Accept: "application/json" } },
    );
  });

  it("lists bills with nothing to filter as a plain /api/bills", async () => {
    const fetchMock = stubFetch([]);

    await api.bills.list();

    expect(fetchMock).toHaveBeenCalledWith("/api/bills", {
      headers: { Accept: "application/json" },
    });
  });

  it("creates a bill with POST and updates it with PUT", async () => {
    const created = stubFetch({ id: 3, ...bill });
    await api.bills.create(bill);
    expect(created).toHaveBeenCalledWith("/api/bills", {
      method: "POST",
      body: JSON.stringify(bill),
      headers: jsonHeaders,
    });

    const updated = stubFetch({ id: 3, ...bill });
    await api.bills.update(3, bill);
    expect(updated).toHaveBeenCalledWith("/api/bills/3", {
      method: "PUT",
      body: JSON.stringify(bill),
      headers: jsonHeaders,
    });
  });

  it("deletes a bill with DELETE", async () => {
    const fetchMock = stubFetch({ counts: {} });

    await api.bills.remove(3);

    expect(fetchMock).toHaveBeenCalledWith("/api/bills/3", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
  });

  it("marks a bill paid with a day and unpaid with none", async () => {
    const paidFetch = stubFetch({ id: 3, ...bill });
    await api.bills.markPaid(3, "2026-11-26");
    expect(paidFetch).toHaveBeenCalledWith("/api/bills/3/paid", {
      method: "POST",
      body: JSON.stringify({ day: "2026-11-26" }),
      headers: jsonHeaders,
    });

    const unpaidFetch = stubFetch({ id: 3, ...bill });
    await api.bills.markUnpaid(3);
    expect(unpaidFetch).toHaveBeenCalledWith("/api/bills/3/unpaid", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  });

  it("passes the payables block of the dashboard through", async () => {
    const payables = {
      unpaid: { total_cents: 415_800, count: 6 },
      overdue: { total_cents: 178_200, count: 3 },
      due_soon: {
        total_cents: 120_000,
        count: 1,
        rows: [
          {
            supplier: "Vantage Software",
            due_date: "2026-12-01",
            total_cents: 120_000,
          },
        ],
      },
      spending: [
        {
          month: "2026-06",
          categories: {
            Software: 26_892,
            Contractors: 0,
            Travel: 0,
            Office: 0,
            Marketing: 0,
            Other: 0,
          },
        },
      ],
    };
    stubFetch({ won: {}, pipeline: {}, funnel: {}, payables });

    const payload = await api.dashboard.get();

    expect(payload.payables).toEqual(payables);
  });
});

describe("api client replies", () => {
  it("reads who added and who changed a record", async () => {
    const fetchMock = stubFetch([
      {
        id: 7,
        ...organization,
        created_by: "alex@brightloop.example",
        updated_by: "priya@brightloop.example",
      },
      { id: 8, ...organization, created_by: null, updated_by: null },
    ]);

    const organizations = await api.organizations.list();

    expect(fetchMock).toHaveBeenCalledWith("/api/organizations", {
      headers: { Accept: "application/json" },
    });
    expect(organizations[0].created_by).toBe("alex@brightloop.example");
    expect(organizations[0].updated_by).toBe("priya@brightloop.example");
    // A record written before this was recorded says so with a null.
    expect(organizations[1].created_by).toBeNull();
    expect(organizations[1].updated_by).toBeNull();
  });
});

describe("api client search", () => {
  it("puts the query on the query string, escaping what it must", async () => {
    const fetchMock = stubFetch([
      { kind: "deal", id: 9, name: "100% Fun Club" },
    ]);

    const found = await api.search.find("100% F");

    expect(fetchMock).toHaveBeenCalledWith("/api/search?q=100%25%20F", {
      headers: { Accept: "application/json" },
    });
    expect(found).toEqual([{ kind: "deal", id: 9, name: "100% Fun Club" }]);
  });

  it("takes a product as a search result", async () => {
    stubFetch([{ kind: "product", id: 12, name: "Priority support" }]);

    const found: SearchResult[] = await api.search.find("priority");

    expect(found).toEqual([
      { kind: "product", id: 12, name: "Priority support" },
    ]);
  });
});

describe("api client accounting", () => {
  const from = "2026-11-01";
  const to = "2026-11-30";
  const figures = {
    from,
    to,
    months: [],
    totals: {
      revenue_cents: 0,
      expenses: {
        Software: 0,
        Contractors: 0,
        Travel: 0,
        Office: 0,
        Marketing: 0,
        Other: 0,
      },
      expenses_cents: 0,
      profit_cents: 0,
      margin_thousandths: null,
    },
  };

  /** One account's page on the entries route, with the page size the figure
   * reads and the offset of the page after it. */
  function entriesPath(account: string, offset = 0): string {
    const suffix = offset > 0 ? `&offset=${offset}` : "";
    return `/api/accounting/entries?account=${account}&from=${from}&to=${to}&limit=200${suffix}`;
  }

  const line = (
    account: string,
    debit: number | null,
    credit: number | null,
  ) => ({ account, debit_cents: debit, credit_cents: credit });

  /** One whole entry the way the entries route answers with it: a figure's
   * list reads the line this one puts on its account. */
  function wholeEntry(
    entryId: number,
    entryDate: string,
    event: string,
    lines: unknown[],
    recordKind = "invoice",
  ) {
    return {
      entry_id: entryId,
      entry_date: entryDate,
      event,
      record_kind: recordKind,
      record_id: entryId,
      reverses_entry_id: null,
      created_by: "ana@example.com",
      debit_total_cents: 0,
      credit_total_cents: 0,
      description: "Sample",
      document_number: null,
      record_label: "Invoice",
      record_path: "/money/invoices/1",
      lines,
    };
  }

  const page = (entries: unknown[], has_more = false) => ({
    entries,
    has_more,
  });

  it("puts the range on the profit and loss path", async () => {
    const fetchMock = stubFetch(figures);

    await api.accounting.profitAndLoss(from, to);

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/accounting/profit-and-loss?from=${from}&to=${to}`,
      { headers: { Accept: "application/json" } },
    );
  });

  it("asks the profit and loss route for its own default with no range", async () => {
    const fetchMock = stubFetch(figures);

    await api.accounting.profitAndLoss();

    expect(fetchMock).toHaveBeenCalledWith("/api/accounting/profit-and-loss", {
      headers: { Accept: "application/json" },
    });
  });

  it("puts the account, the range and a full page on the entries path", async () => {
    const fetchMock = stubFetch(page([]));

    await api.accounting.entries("expense_software", from, to);

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/accounting/entries?account=expense_software&from=${from}&to=${to}&limit=200`,
      { headers: { Accept: "application/json" } },
    );
  });

  it("calls the entries route once per account and returns the rows date then entry", async () => {
    const replies: Record<string, unknown> = {
      [entriesPath("revenue")]: page([
        wholeEntry(7, "2026-11-12", "issue_invoice", [
          line("receivable", 105_000, null),
          line("revenue", null, 100_000),
          line("tax_payable", null, 5_000),
        ]),
        wholeEntry(3, "2026-11-05", "issue_invoice", [
          line("receivable", 52_500, null),
          line("revenue", null, 50_000),
          line("tax_payable", null, 2_500),
        ]),
      ]),
      [entriesPath("expense_software")]: page([
        wholeEntry(
          4,
          "2026-11-05",
          "add_bill",
          [
            line("expense_software", 40_000, null),
            line("payable", null, 40_000),
          ],
          "bill",
        ),
      ]),
    };
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({ ok: true, json: async () => replies[url] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const rows = await api.accounting.entriesFor(
      ["revenue", "expense_software"],
      from,
      to,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      rows.map((row) => [
        row.entry_date,
        row.entry_id,
        row.account,
        row.debit_cents,
        row.credit_cents,
      ]),
    ).toEqual([
      ["2026-11-05", 3, "revenue", null, 50_000],
      ["2026-11-05", 4, "expense_software", 40_000, null],
      ["2026-11-12", 7, "revenue", null, 100_000],
    ]);
  });

  it("reads the pages after the first when a period holds more than one", async () => {
    const replies: Record<string, unknown> = {
      [entriesPath("revenue")]: page(
        [
          wholeEntry(1, "2026-11-02", "issue_invoice", [
            line("revenue", null, 10_000),
          ]),
        ],
        true,
      ),
      [entriesPath("revenue", 1)]: page([
        wholeEntry(2, "2026-11-09", "issue_invoice", [
          line("revenue", null, 20_000),
        ]),
      ]),
    };
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({ ok: true, json: async () => replies[url] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const rows = await api.accounting.entries("revenue", from, to);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rows.map((row) => row.entry_id)).toEqual([1, 2]);
    expect(rows.map((row) => row.credit_cents)).toEqual([10_000, 20_000]);
  });

  it("reads a figure from the books' first entry with no lower bound", async () => {
    const openPath = (account: string, offset = 0): string => {
      const suffix = offset > 0 ? `&offset=${offset}` : "";
      return `/api/accounting/entries?account=${account}&to=${to}&limit=200${suffix}`;
    };
    const replies: Record<string, unknown> = {
      [openPath("receivable")]: page(
        [
          wholeEntry(5, "2025-12-01", "issue_invoice", [
            line("receivable", 100_000, null),
          ]),
        ],
        true,
      ),
      [openPath("receivable", 1)]: page([
        wholeEntry(
          9,
          "2026-01-04",
          "record_payment",
          [line("receivable", null, 40_000)],
          "payment",
        ),
      ]),
    };
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({ ok: true, json: async () => replies[url] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const rows = await api.accounting.entriesFor(["receivable"], "", to);

    // No lower bound on the query at all: the list runs from the books' own
    // first entry up to the day (accounting decision 27).
    expect(fetchMock.mock.calls[0][0]).toBe(openPath("receivable"));
    expect(fetchMock.mock.calls[0][0]).not.toContain("from=");
    // The pages after the first are still read, so the list is whole.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rows.map((row) => row.entry_id)).toEqual([5, 9]);
    // With a lower bound the path keeps it, which the case above — the same
    // read asked with `from` — already holds.
  });

  it("fails the whole list when one account's route refuses", async () => {
    const fetchMock = vi.fn((url: string) =>
      url.includes("expense_software")
        ? Promise.resolve({ ok: false, status: 500, json: async () => ({}) })
        : Promise.resolve({
            ok: true,
            json: async () => page([]),
          }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      api.accounting.entriesFor(["revenue", "expense_software"], from, to),
    ).rejects.toThrow("/api/accounting/entries?account=expense_software");
  });
});
