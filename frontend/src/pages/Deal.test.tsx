import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  api,
  type Activity,
  type CompanySettings,
  type Contact,
  type Deal as DealRecord,
  type InvoiceDetail,
  type Organization,
} from "../api/client";
import { invoicesApi } from "../api/invoices";
import Deal from "./Deal";
import { type RecordPanel } from "../components/RecordPanels";
import DealInvoices from "./money/DealInvoices";

vi.mock("../api/client", () => ({
  api: {
    organizations: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    contacts: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    deals: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
    },
    activities: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    dashboard: { get: vi.fn() },
    products: { list: vi.fn() },
    settings: { get: vi.fn() },
  },
  logoDataUrl: vi.fn(),
}));

vi.mock("../api/invoices", () => ({
  invoicesApi: {
    list: vi.fn(),
    create: vi.fn(),
    issue: vi.fn(),
    get: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    void: vi.fn(),
  },
}));

const organizations: Organization[] = [
  {
    id: 7,
    name: "Northwind Traders",
    website: null,
    industry: null,
    notes: null,
    billing_address: null,
  },
];

const contacts: Contact[] = [
  {
    id: 1,
    name: "Ana Silva",
    email: null,
    phone: null,
    job_title: null,
    organization_id: 7,
    status: "customer",
  },
];

const deal: DealRecord = {
  id: 1,
  name: "Store rollout",
  organization_id: 7,
  contact_id: 1,
  stage: "Proposal",
  value_cents: 100_000,
  probability: 50,
  close_date: "2027-01-15",
  position: 0,
};

const settings: CompanySettings = {
  id: 1,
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
  logo_content_type: null,
  opening_balance_cents: null,
  opening_balance_date: null,
  copilot_model: "openrouter/free",
  updated_by: "priya@brightloop.example",
  updated_at: "2026-11-22T09:30:00+00:00",
};

function invoiceWith(overrides: Partial<InvoiceDetail> = {}): InvoiceDetail {
  return {
    id: 5,
    number: "INV-0001",
    deal_id: 1,
    quote_id: null,
    organization_id: 7,
    deal_name: "Store rollout",
    organization_name: "Northwind Traders",
    status: "issued",
    issue_date: "2026-11-20",
    due_date: "2026-12-20",
    subtotal_cents: 100_000,
    tax_label: "Sales tax",
    tax_rate_thousandths: 8875,
    tax_cents: 8_875,
    total_cents: 108_875,
    paid_cents: 0,
    balance_cents: 108_875,
    bill_to_name: "Northwind Traders",
    bill_to_address: null,
    bill_to_contact_name: "Ana Silva",
    bill_to_contact_email: null,
    lines: [],
    payments: [],
    ...overrides,
  };
}

const PANELS: RecordPanel<DealRecord>[] = [
  { name: "Invoices", Panel: DealInvoices },
];

const activities: Activity[] = [
  {
    id: 1,
    type: "call",
    contact_id: null,
    deal_id: 1,
    description: "Called about rollout",
    happened_at: "2026-11-10T09:00:00",
    follow_up_date: null,
    done: false,
  },
  {
    id: 2,
    type: "note",
    contact_id: null,
    deal_id: 2,
    description: "Other deal note",
    happened_at: "2026-11-11T09:00:00",
    follow_up_date: null,
    done: false,
  },
  {
    id: 3,
    type: "email",
    contact_id: 1,
    deal_id: null,
    description: "Email to Ana",
    happened_at: "2026-11-12T09:00:00",
    follow_up_date: null,
    done: false,
  },
  {
    id: 4,
    type: "stage_change",
    contact_id: null,
    deal_id: 1,
    description: "Stage set to Proposal",
    happened_at: "2026-11-09T09:00:00",
    follow_up_date: null,
    done: false,
  },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.deals.list).mockResolvedValue([deal]);
  vi.mocked(api.organizations.list).mockResolvedValue(organizations);
  vi.mocked(api.contacts.list).mockResolvedValue(contacts);
  vi.mocked(api.activities.list).mockResolvedValue(activities);
  vi.mocked(api.products.list).mockResolvedValue([]);
  vi.mocked(api.settings.get).mockResolvedValue(settings);
  vi.mocked(invoicesApi.list).mockResolvedValue([]);
});

function renderDeal(id = 1) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/deals/${id}`]}>
        <Routes>
          <Route path="/deals/:id" element={<Deal />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/**
 * The panel's dialog follows the route's query, so these links move the route
 * to the same address again — with and without the query — while the page
 * stays mounted, which is the failure the query state exists for.
 */
function renderPanel(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route
              path="/deals/:id"
              element={
                <>
                  <Deal panels={PANELS} />
                  <nav>
                    <Link to="/deals/1?invoice=new">
                      Revisit with the query
                    </Link>
                    <Link to="/deals/1">Leave without the query</Link>
                  </nav>
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
    queryClient,
  };
}

function itemFor(description: string): HTMLElement {
  const text = screen.getByText(description);
  const item = text.closest("li");
  if (!item) {
    throw new Error(`No timeline item found for ${description}`);
  }
  return item;
}

describe("Deal detail page", () => {
  it("shows a loading message while the list is pending", () => {
    vi.mocked(api.deals.list).mockImplementation(() => new Promise(() => {}));
    renderDeal();

    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("reports a missing deal with a way back", async () => {
    renderDeal(999);

    expect(
      await screen.findByRole("heading", { name: "Deal not found" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "← Deals" })).toBeTruthy();
  });

  it("shows the deal with its links and timeline", async () => {
    renderDeal();

    expect(
      await screen.findByRole("heading", { name: "Store rollout" }),
    ).toBeTruthy();
    expect(screen.getByText("Proposal")).toBeTruthy();
    expect(screen.getByText("$1,000")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("Jan 15, 2027")).toBeTruthy();

    const orgLink = screen.getByRole("link", { name: "Northwind Traders" });
    expect(orgLink.getAttribute("href")).toBe("/organizations/7");
    const contactLink = screen.getByRole("link", { name: "Ana Silva" });
    expect(contactLink.getAttribute("href")).toBe("/contacts/1");

    // Only this deal's activities land in the timeline.
    expect(screen.getByText("Called about rollout")).toBeTruthy();
    expect(screen.getByText("Stage set to Proposal")).toBeTruthy();
    expect(screen.queryByText("Other deal note")).toBeNull();
    expect(screen.queryByText("Email to Ana")).toBeNull();
    expect(screen.getByRole("link", { name: "← Deals" })).toBeTruthy();
  });

  it("falls back to dashes for missing org and contact", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([
      { ...deal, organization_id: 99, contact_id: null },
    ]);
    renderDeal();

    await screen.findByRole("heading", { name: "Store rollout" });
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Northwind Traders" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Ana Silva" })).toBeNull();
  });

  it("says so when nothing is logged for the deal", async () => {
    vi.mocked(api.activities.list).mockResolvedValue([]);
    renderDeal();

    expect(await screen.findByText("Nothing logged yet.")).toBeTruthy();
  });

  it("logs an activity on the deal", async () => {
    vi.mocked(api.activities.create).mockResolvedValue(activities[0]);
    renderDeal();
    await screen.findByText("Called about rollout");

    fireEvent.click(screen.getByRole("button", { name: "Log activity" }));
    const dialog = await screen.findByRole("dialog", { name: "Log activity" });
    fireEvent.change(within(dialog).getByLabelText("Description"), {
      target: { value: "Follow-up call booked" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Log" }));

    await waitFor(() =>
      expect(api.activities.create).toHaveBeenCalledWith({
        type: "note",
        contact_id: null,
        deal_id: 1,
        description: "Follow-up call booked",
        happened_at: expect.any(String),
        follow_up_date: null,
        done: false,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("edits a timeline activity with values prefilled", async () => {
    vi.mocked(api.activities.update).mockResolvedValue(activities[0]);
    renderDeal();
    await screen.findByText("Called about rollout");

    fireEvent.click(
      within(itemFor("Called about rollout")).getByRole("button", {
        name: "Edit",
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edit activity" });
    expect(
      (within(dialog).getByLabelText("Description") as HTMLTextAreaElement)
        .value,
    ).toBe("Called about rollout");

    fireEvent.change(within(dialog).getByLabelText("Description"), {
      target: { value: "Called about rollout again" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(api.activities.update).toHaveBeenCalledWith(1, {
        type: "call",
        contact_id: null,
        deal_id: 1,
        description: "Called about rollout again",
        happened_at: "2026-11-10T09:00",
        follow_up_date: null,
        done: false,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("deletes a timeline activity after confirming", async () => {
    vi.mocked(api.activities.remove).mockResolvedValue({});
    renderDeal();
    await screen.findByText("Called about rollout");

    fireEvent.click(
      within(itemFor("Called about rollout")).getByRole("button", {
        name: "Delete",
      }),
    );
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete activity?",
    });
    expect(within(dialog).getByText("Called about rollout")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(api.activities.remove).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("hides edit and delete on stage-change entries", async () => {
    renderDeal();
    await screen.findByText("Called about rollout");

    expect(screen.getByText("Stage change")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    expect(screen.queryByText("Other deal note")).toBeNull();
  });

  it("labels follow-ups as done, late, upcoming or absent", async () => {
    vi.mocked(api.activities.list).mockResolvedValue([
      {
        id: 10,
        type: "note",
        contact_id: null,
        deal_id: 1,
        description: "Done follow-up",
        happened_at: "2026-11-10T09:00:00",
        follow_up_date: "2026-01-01",
        done: true,
      },
      {
        id: 11,
        type: "call",
        contact_id: null,
        deal_id: 1,
        description: "Overdue follow-up",
        happened_at: "2026-11-10T09:00:00",
        follow_up_date: "2020-06-01",
        done: false,
      },
      {
        id: 12,
        type: "email",
        contact_id: null,
        deal_id: 1,
        description: "Future follow-up",
        happened_at: "2026-11-10T09:00:00",
        follow_up_date: "2030-01-01",
        done: false,
      },
      {
        id: 13,
        type: "note",
        contact_id: null,
        deal_id: 1,
        description: "No due date",
        happened_at: "2026-11-10T09:00:00",
        follow_up_date: null,
        done: false,
      },
    ]);
    renderDeal();
    await screen.findByText("Done follow-up");

    expect(
      within(itemFor("Done follow-up")).getByText("Follow-up done"),
    ).toBeTruthy();
    expect(
      within(itemFor("Overdue follow-up")).getByText(
        /^Follow-up: \d+ days late$/,
      ),
    ).toBeTruthy();
    expect(
      within(itemFor("Future follow-up")).getByText("Follow-up: Jan 1, 2030"),
    ).toBeTruthy();
    expect(within(itemFor("No due date")).queryByText(/Follow-up/)).toBeNull();
  });
});

describe("who added and who changed it", () => {
  it("shows both lines with an email", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([
      {
        ...deal,
        created_by: "alex@brightloop.example",
        updated_by: "priya@brightloop.example",
      },
    ]);

    renderDeal();

    expect(
      await screen.findByRole("heading", { name: "Store rollout" }),
    ).toBeTruthy();
    expect(screen.getByText("Added by")).toBeTruthy();
    expect(screen.getByText("alex@brightloop.example")).toBeTruthy();
    expect(screen.getByText("Last changed by")).toBeTruthy();
    expect(screen.getByText("priya@brightloop.example")).toBeTruthy();
  });

  it("leaves a line out when there is nobody for it", async () => {
    renderDeal();

    expect(
      await screen.findByRole("heading", { name: "Store rollout" }),
    ).toBeTruthy();
    expect(screen.queryByText("Added by")).toBeNull();
    expect(screen.queryByText("Last changed by")).toBeNull();

    cleanup();
    vi.mocked(api.deals.list).mockResolvedValue([
      { ...deal, created_by: "alex@brightloop.example" },
    ]);
    renderDeal();

    expect(
      await screen.findByRole("heading", { name: "Store rollout" }),
    ).toBeTruthy();
    expect(screen.getByText("Added by")).toBeTruthy();
    expect(screen.queryByText("Last changed by")).toBeNull();
  });
});

describe("the deal's invoices panel", () => {
  it("offers Create invoice on a won deal with no invoice", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    renderPanel("/deals/1");

    await screen.findByRole("heading", { name: "Store rollout" });
    expect(await screen.findByText("No invoices yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create invoice" })).toBeTruthy();
  });

  it("hides it while the deal is not won, and while an invoice holds the deal", async () => {
    renderPanel("/deals/1");
    await screen.findByRole("heading", { name: "Store rollout" });
    expect(screen.queryByRole("button", { name: "Create invoice" })).toBeNull();

    cleanup();
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    vi.mocked(invoicesApi.list).mockResolvedValue([
      invoiceWith({
        status: "draft",
        number: null,
        issue_date: null,
        due_date: null,
        balance_cents: null,
      }),
    ]);
    renderPanel("/deals/1");
    expect(await screen.findByRole("link", { name: "Draft" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create invoice" })).toBeNull();
  });

  it("offers it again once the only invoice left is void", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    vi.mocked(invoicesApi.list).mockResolvedValue([
      invoiceWith({ status: "void" }),
    ]);
    renderPanel("/deals/1");

    await screen.findByText("INV-0001");
    expect(screen.getByRole("button", { name: "Create invoice" })).toBeTruthy();
    expect(screen.getByText("Void")).toBeTruthy();
  });

  it("opens the dialog from the route's query and again on a revisit", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    renderPanel("/deals/1?invoice=new");

    const dialog = await screen.findByRole("dialog", {
      name: "Create invoice",
    });
    expect(within(dialog).getByLabelText("Description")).toBeTruthy();

    cleanup();
    renderPanel("/deals/1?invoice=new");
    expect(
      await screen.findByRole("dialog", { name: "Create invoice" }),
    ).toBeTruthy();
  });

  it("follows the query while the page stays mounted", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    renderPanel("/deals/1");
    await screen.findByRole("heading", { name: "Store rollout" });

    fireEvent.click(screen.getByRole("button", { name: "Create invoice" }));
    expect(
      await screen.findByRole("dialog", { name: "Create invoice" }),
    ).toBeTruthy();

    // The same address again must not close what it opened.
    fireEvent.click(
      screen.getByRole("link", { name: "Revisit with the query" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Create invoice" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("link", { name: "Leave without the query" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("saves the draft from the dialog and closes it", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    vi.mocked(invoicesApi.create).mockResolvedValue(
      invoiceWith({ status: "draft", number: null }),
    );
    renderPanel("/deals/1?invoice=new");
    const dialog = await screen.findByRole("dialog", {
      name: "Create invoice",
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(invoicesApi.create).toHaveBeenCalledWith({
        deal_id: 1,
        lines: [
          {
            product_id: null,
            description: "Store rollout",
            quantity: 1,
            unit_price_cents: 100_000,
          },
        ],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("re-reads the Accounting entries when an invoice is issued", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    vi.mocked(invoicesApi.create).mockResolvedValue(
      invoiceWith({ status: "draft", number: null }),
    );
    vi.mocked(invoicesApi.issue).mockResolvedValue(invoiceWith());
    const { queryClient } = renderPanel("/deals/1?invoice=new");
    const dialog = await screen.findByRole("dialog", {
      name: "Create invoice",
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and issue" }),
    );

    await waitFor(() => expect(invoicesApi.issue).toHaveBeenCalled());
    // Issuing posted the entry, so the Journal, the ledgers and the panels
    // are read again rather than left on the reply they held (AGENTS, every
    // write settles on the server's copy).
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["entries"] }),
    );
  });

  it("keeps the dialog open with the message when the issue is refused", async () => {
    vi.mocked(api.deals.list).mockResolvedValue([{ ...deal, stage: "Won" }]);
    vi.mocked(invoicesApi.create).mockResolvedValue(
      invoiceWith({
        status: "draft",
        number: null,
        lines: [
          {
            id: 11,
            invoice_id: 5,
            product_id: null,
            description: "Store rollout",
            quantity: 1,
            unit_price_cents: 100_000,
            position: 0,
          },
        ],
      }),
    );
    vi.mocked(invoicesApi.issue).mockRejectedValue(
      new Error("This draft has already been issued."),
    );
    renderPanel("/deals/1?invoice=new");
    const dialog = await screen.findByRole("dialog", {
      name: "Create invoice",
    });

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save and issue" }),
    );

    await waitFor(() => expect(invoicesApi.issue).toHaveBeenCalled());
    // The refusal reaches the person: the message is on the page, and the
    // dialog has not closed as though the invoice were issued.
    await waitFor(() =>
      expect(screen.queryByRole("alert")?.textContent).toBe(
        "This draft has already been issued.",
      ),
    );
    expect(screen.getByRole("dialog", { name: "Create invoice" })).toBeTruthy();
  });
});
