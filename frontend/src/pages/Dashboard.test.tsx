import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  api,
  type Activity,
  type Contact,
  type DashboardPayload,
  type Deal,
} from "../api/client";
import { AGING_BUCKETS, AGING_COLORS } from "../lib/invoice";
import Dashboard from "./Dashboard";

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
  },
}));

const contacts: Contact[] = [
  {
    id: 1,
    name: "Ana Silva",
    email: null,
    phone: null,
    job_title: null,
    organization_id: null,
    status: "customer",
  },
  {
    id: 2,
    name: "Ben Carter",
    email: null,
    phone: null,
    job_title: null,
    organization_id: null,
    status: "lead",
  },
];

const deals: Deal[] = [
  {
    id: 10,
    name: "Store rollout",
    organization_id: 7,
    contact_id: null,
    stage: "New",
    value_cents: 100_000,
    probability: 10,
    close_date: null,
    position: 0,
  },
  {
    id: 11,
    name: "Warehouse upgrade",
    organization_id: 7,
    contact_id: null,
    stage: "Proposal",
    value_cents: 200_000,
    probability: 50,
    close_date: null,
    position: 1,
  },
];

const overdueFollowUp: Activity = {
  id: 201,
  type: "call",
  contact_id: 2,
  deal_id: null,
  description: "Call Ben back",
  happened_at: "2000-01-01T09:00:00",
  follow_up_date: "2020-06-01",
  done: false,
};

const upcomingFollowUp: Activity = {
  id: 202,
  type: "note",
  contact_id: null,
  deal_id: 11,
  description: "Send proposal",
  happened_at: "2000-01-02T09:00:00",
  follow_up_date: "2030-01-01",
  done: false,
};

const undatedFollowUp: Activity = {
  id: 203,
  type: "email",
  contact_id: null,
  deal_id: null,
  description: "Check in",
  happened_at: "2000-01-03T09:00:00",
  follow_up_date: null,
  done: false,
};

const recentActivity: Activity[] = [
  {
    id: 101,
    type: "call",
    contact_id: 1,
    deal_id: null,
    description: "Called Ana about pricing",
    happened_at: "2000-01-01T09:30:00",
    follow_up_date: null,
    done: false,
  },
  {
    id: 102,
    type: "note",
    contact_id: null,
    deal_id: 10,
    description: "Store rollout notes",
    happened_at: "2000-01-02T09:30:00",
    follow_up_date: null,
    done: false,
  },
  {
    id: 103,
    type: "email",
    contact_id: null,
    deal_id: null,
    description: "Newsletter sent",
    happened_at: "2000-01-03T09:30:00",
    follow_up_date: null,
    done: false,
  },
];

const twelveMonths = [
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
  "2026-11",
  "2026-12",
];

const payables: DashboardPayload["payables"] = {
  unpaid: { total_cents: 415_800, count: 6 },
  overdue: { total_cents: 178_200, count: 3 },
  due_soon: {
    total_cents: 120_000,
    count: 3,
    rows: [
      {
        supplier: "Cedar Contractors",
        due_date: "2030-01-05",
        total_cents: 64_800,
      },
      {
        supplier: "Vantage Software",
        due_date: "2030-01-15",
        total_cents: 35_200,
      },
      {
        supplier: "Riverview Property",
        due_date: "2030-02-01",
        total_cents: 20_000,
      },
    ],
  },
  spending: twelveMonths.map((month, index) => ({
    month,
    categories: {
      Software: index === 3 ? 24_000 : 0,
      Contractors: 6_000,
      Travel: 0,
      Office: 9_180,
      Marketing: 0,
      Other: 0,
    },
  })),
};

const cashFlow: DashboardPayload["cash_flow"] = {
  months: twelveMonths.map((month, index) => ({
    month,
    money_in_cents: index * 6_000,
    money_out_cents: index * 4_000,
    balance_cents: 100_000 + index * 5_000,
  })),
  today_cents: 155_000,
  forecast: [
    {
      end_date: "2026-12-31",
      balance_cents: 260_000,
      invoices: [
        {
          number: "INV-0042",
          expected_date: "2026-12-05",
          balance_cents: 90_000,
        },
      ],
      bills: [
        {
          supplier: "Vantage Software",
          due_date: "2026-12-10",
          expected_date: "2026-12-10",
          total_cents: 15_000,
        },
      ],
    },
    {
      end_date: "2027-01-31",
      balance_cents: 300_000,
      invoices: [],
      bills: [],
    },
    {
      end_date: "2027-02-28",
      balance_cents: 330_000,
      invoices: [],
      bills: [],
    },
  ],
  deals: [
    {
      name: "Warehouse upgrade",
      expected_date: "2026-12-20",
      expected_cents: 100_000,
    },
  ],
};

const payload: DashboardPayload = {
  won: {
    months: twelveMonths.map((month, index) => ({
      month,
      revenue_cents: index * 100_000,
      deals: index % 2,
    })),
    total_revenue_cents: 6_600_000,
    total_deals: 6,
  },
  pipeline: { value_cents: 3_500_000, expected_cents: 1_750_000, count: 7 },
  funnel: {
    stages: [
      { stage: "New", count: 2, value_cents: 100_000, expected_cents: 10_000 },
      {
        stage: "Qualified",
        count: 1,
        value_cents: 200_000,
        expected_cents: 50_000,
      },
      { stage: "Proposal", count: 0, value_cents: 0, expected_cents: 0 },
      {
        stage: "Negotiation",
        count: 1,
        value_cents: 50_000,
        expected_cents: 37_500,
      },
    ],
    won_12m_cents: 5_000_000,
    won_12m_count: 6,
    lost_cents: 500_000,
    lost_count: 1,
  },
  money: {
    owed_cents: 1_800_000,
    overdue_cents: 700_000,
    aging: [
      { bucket: "not yet due", cents: 1_100_000 },
      { bucket: "1 to 30", cents: 400_000 },
      { bucket: "31 to 60", cents: 200_000 },
      { bucket: "61 to 90", cents: 100_000 },
      { bucket: "over 90", cents: 0 },
    ],
    payments: twelveMonths.map((month, index) => ({
      month,
      cents: index * 5_000,
    })),
  },
  recent_activity: recentActivity,
  follow_ups: {
    overdue: [overdueFollowUp],
    upcoming: [upcomingFollowUp, undatedFollowUp],
    overdue_count: 1,
    open_count: 3,
  },
  payables,
  cash_flow: cashFlow,
};

const emptyPayload: DashboardPayload = {
  won: { months: [], total_revenue_cents: 0, total_deals: 0 },
  pipeline: { value_cents: 0, expected_cents: 0, count: 0 },
  funnel: {
    stages: [
      { stage: "New", count: 0, value_cents: 0, expected_cents: 0 },
      { stage: "Qualified", count: 0, value_cents: 0, expected_cents: 0 },
      { stage: "Proposal", count: 0, value_cents: 0, expected_cents: 0 },
      { stage: "Negotiation", count: 0, value_cents: 0, expected_cents: 0 },
    ],
    won_12m_cents: 0,
    won_12m_count: 0,
    lost_cents: 0,
    lost_count: 0,
  },
  money: {
    owed_cents: 0,
    overdue_cents: 0,
    aging: [
      { bucket: "not yet due", cents: 0 },
      { bucket: "1 to 30", cents: 0 },
      { bucket: "31 to 60", cents: 0 },
      { bucket: "61 to 90", cents: 0 },
      { bucket: "over 90", cents: 0 },
    ],
    payments: [],
  },
  recent_activity: [],
  follow_ups: {
    overdue: [],
    upcoming: [],
    overdue_count: 0,
    open_count: 0,
  },
  payables: {
    unpaid: { total_cents: 0, count: 0 },
    overdue: { total_cents: 0, count: 0 },
    due_soon: { total_cents: 0, count: 0, rows: [] },
    spending: [],
  },
  cash_flow: { months: [], today_cents: null, forecast: [], deals: [] },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * jsdom has no layout to measure, so every chart container reports the same
 * fixed size and Recharts draws its real SVG instead of waiting forever.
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.dashboard.get).mockResolvedValue(payload);
  vi.mocked(api.contacts.list).mockResolvedValue(contacts);
  vi.mocked(api.deals.list).mockResolvedValue(deals);
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});
function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>,
  );
}

function kpiSection(label: string): HTMLElement {
  const section = screen.getByText(label).closest("section");
  if (!section) {
    throw new Error(`No KPI section found for ${label}`);
  }
  return section as HTMLElement;
}

function panelSection(heading: string): HTMLElement {
  const section = screen
    .getByRole("heading", { name: heading })
    .closest("section");
  if (!section) {
    throw new Error(`No panel found for ${heading}`);
  }
  return section as HTMLElement;
}

describe("Dashboard page", () => {
  it("shows a loading message while the payload is pending", () => {
    vi.mocked(api.dashboard.get).mockImplementation(
      () => new Promise(() => {}),
    );
    renderDashboard();

    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("reports an error when the payload fails to load", async () => {
    vi.mocked(api.dashboard.get).mockRejectedValue(new Error("boom"));
    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load the dashboard.");
    expect(screen.queryByText("Open pipeline")).toBeNull();
  });

  it("summarizes the numbers in KPI cards and the date range", async () => {
    renderDashboard();

    expect(
      await screen.findByText("Sales at a glance · Jan 2026 – Dec 2026"),
    ).toBeTruthy();
    const revenueKpi = kpiSection("Revenue won, last 12 months");
    const pipelineKpi = kpiSection("Open pipeline");
    const expectedKpi = kpiSection("Expected revenue");
    const overdueKpi = kpiSection("Overdue follow-ups");
    expect(within(revenueKpi).getByText("$66,000")).toBeTruthy();
    expect(within(revenueKpi).getByText("6 deals won")).toBeTruthy();
    expect(within(pipelineKpi).getByText("$35,000")).toBeTruthy();
    expect(within(pipelineKpi).getByText("7 open deals")).toBeTruthy();
    expect(within(expectedKpi).getByText("$17,500")).toBeTruthy();
    expect(within(overdueKpi).getByText("1")).toBeTruthy();
    expect(within(overdueKpi).getByText("of 3 open follow-ups")).toBeTruthy();
  });

  it("draws the revenue chart, funnel and chips", async () => {
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Revenue won per month" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Deals won per month" }),
    ).toBeTruthy();

    const funnel = panelSection("Sales funnel");
    expect(within(funnel).getByText("New")).toBeTruthy();
    expect(within(funnel).getByText("2 deals")).toBeTruthy();
    // One deal in a stage is labelled in the singular.
    expect(within(funnel).getAllByText("1 deal")).toHaveLength(2);
    expect(within(funnel).getByText("Won, 12 months")).toBeTruthy();
    expect(within(funnel).getByText("$50,000")).toBeTruthy();
    expect(within(funnel).getByText("Lost")).toBeTruthy();
    expect(within(funnel).getByText("$5,000")).toBeTruthy();
  });

  it("names every chart's series in plain words on hover", async () => {
    renderDashboard();
    await screen.findByRole("heading", { name: "Revenue won per month" });

    const charts: [HTMLElement, string, string][] = [
      [panelSection("Revenue won per month"), "Revenue", "revenueCents"],
      [panelSection("Deals won per month"), "Deals", "deals"],
      [panelSection("Payments received"), "Received", "cents"],
    ];
    for (const [panel, plain, dataKey] of charts) {
      const wrapper = panel.querySelector(".recharts-wrapper") as Element;
      expect(wrapper, dataKey).toBeTruthy();
      fireEvent.mouseMove(wrapper, { clientX: 200, clientY: 160 });
      // The tooltip reads like the rest of the page: no raw field names.
      await waitFor(() =>
        expect(
          wrapper.querySelector(".recharts-default-tooltip")?.textContent ?? "",
        ).toContain(plain),
      );
      const text =
        wrapper.querySelector(".recharts-default-tooltip")?.textContent ?? "";
      expect(text, dataKey).not.toContain(dataKey);
    }
  });

  it("shows the Money section's two figures from the payload", async () => {
    renderDashboard();

    const money = (
      await screen.findByRole("heading", { name: "Money" })
    ).closest(".money-section") as HTMLElement;
    expect(money).toBeTruthy();
    const customers = money.querySelector(".money-customers") as HTMLElement;
    const owed = within(customers)
      .getByText("Owed by customers")
      .closest("section") as HTMLElement;
    const overdue = within(customers)
      .getByText("Overdue")
      .closest("section") as HTMLElement;
    expect(within(owed).getByText("$18,000")).toBeTruthy();
    expect(
      within(owed).getByText("Issued invoices; drafts and void left out"),
    ).toBeTruthy();
    expect(within(overdue).getByText("$7,000")).toBeTruthy();
    expect(
      within(overdue).getByText("Still owed after the due date"),
    ).toBeTruthy();
  });

  it("draws the five aging buckets from the payload in the ramp's five colors", async () => {
    renderDashboard();
    await screen.findByRole("heading", { name: "Money" });
    const aging = panelSection("How late the money is");

    const rows = ["not yet due", "1 to 30", "31 to 60", "61 to 90", "over 90"];
    const amounts = ["$11,000", "$4,000", "$2,000", "$1,000", "$0"];
    for (const [index, label] of rows.entries()) {
      expect(within(aging).getByText(label)).toBeTruthy();
      expect(within(aging).getByText(amounts[index])).toBeTruthy();
    }
    // Bars are sized against the largest bucket, oldest money widest.
    const widths = Array.from(aging.querySelectorAll(".aging-fill")).map(
      (fill) => (fill as HTMLElement).style.width,
    );
    expect(widths).toEqual(["100%", "36%", "18%", "9%", "0%"]);
    // One fill per bucket, each in its place in the aging ramp, so the
    // dashboard and the Aged balances page always agree (decision 6).
    const fills = Array.from(aging.querySelectorAll(".aging-fill"));
    expect(fills).toHaveLength(AGING_BUCKETS.length);
    expect(fills.map((fill) => (fill as HTMLElement).style.background)).toEqual(
      AGING_BUCKETS.map((bucket) => AGING_COLORS[bucket]),
    );
  });

  it("plots the payments on the same 12 months as the other charts", async () => {
    renderDashboard();
    await screen.findByRole("heading", { name: "Money" });
    const payments = panelSection("Payments received");

    expect(
      within(payments).getByText(
        "Last 12 months, by the day each payment arrived",
      ),
    ).toBeTruthy();
    expect(payments.querySelector(".chart-box")).toBeTruthy();
    expect(
      payments.querySelectorAll(".recharts-responsive-container"),
    ).toHaveLength(1);
  });

  it("lists recent activity with the record behind each entry", async () => {
    renderDashboard();

    expect(await screen.findByText("Called Ana about pricing")).toBeTruthy();
    const recent = panelSection("Recent activity");
    expect(within(recent).getByText("Ana Silva")).toBeTruthy();
    expect(within(recent).getByText("Store rollout notes")).toBeTruthy();
    expect(within(recent).getByText("Store rollout")).toBeTruthy();
    expect(within(recent).getByText("Newsletter sent")).toBeTruthy();
    expect(within(recent).getByText("Jan 1")).toBeTruthy();
  });

  it("groups open follow-ups as overdue and upcoming", async () => {
    renderDashboard();

    expect(await screen.findByText("Call Ben back")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Overdue" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Upcoming" })).toBeTruthy();

    const overdueRow = screen.getByText("Call Ben back").closest("li");
    expect(overdueRow).toBeTruthy();
    expect(
      within(overdueRow as HTMLElement).getByText("Ben Carter"),
    ).toBeTruthy();
    expect(
      within(overdueRow as HTMLElement).getByText(/^\d+ days late$/),
    ).toBeTruthy();

    const upcomingRow = screen.getByText("Send proposal").closest("li");
    expect(upcomingRow).toBeTruthy();
    expect(
      within(upcomingRow as HTMLElement).getByText("Warehouse upgrade"),
    ).toBeTruthy();
    expect(
      within(upcomingRow as HTMLElement).getByText("Jan 1, 2030"),
    ).toBeTruthy();

    const undatedRow = screen.getByText("Check in").closest("li");
    expect(undatedRow).toBeTruthy();
    expect(within(undatedRow as HTMLElement).queryByText(/late$/)).toBeNull();
  });

  it("marks a follow-up done from its checkbox", async () => {
    renderDashboard();
    const button = await screen.findByRole("button", {
      name: "Mark done: Call Ben back",
    });

    fireEvent.click(button);

    await waitFor(() =>
      expect(api.activities.update).toHaveBeenCalledWith(201, {
        type: "call",
        contact_id: 2,
        deal_id: null,
        description: "Call Ben back",
        happened_at: "2000-01-01T09:00:00",
        follow_up_date: "2020-06-01",
        done: true,
      }),
    );
  });

  it("stays on the page when marking done fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    vi.mocked(api.activities.update).mockRejectedValue(
      new Error("Save failed."),
    );
    renderDashboard();
    const button = await screen.findByRole("button", {
      name: "Mark done: Call Ben back",
    });

    fireEvent.click(button);

    await waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(api.activities.update).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Call Ben back")).toBeTruthy();
  });

  it("renders zeroed KPIs and no open follow-ups", async () => {
    vi.mocked(api.dashboard.get).mockResolvedValue(emptyPayload);
    renderDashboard();

    expect(await screen.findByText("Revenue won per month")).toBeTruthy();
    expect(screen.queryByText(/Sales at a glance/)).toBeNull();
    const revenueKpi = kpiSection("Revenue won, last 12 months");
    const pipelineKpi = kpiSection("Open pipeline");
    const overdueKpi = kpiSection("Overdue follow-ups");
    expect(within(revenueKpi).getByText("$0")).toBeTruthy();
    expect(within(revenueKpi).getByText("0 deals won")).toBeTruthy();
    expect(within(pipelineKpi).getByText("0 open deals")).toBeTruthy();
    expect(within(overdueKpi).getByText("0")).toBeTruthy();
    expect(within(overdueKpi).getByText("of 0 open follow-ups")).toBeTruthy();

    const funnel = panelSection("Sales funnel");
    expect(within(funnel).getAllByText("0 deals")).toHaveLength(4);
    expect(within(funnel).getByText("Won, 12 months")).toBeTruthy();
    expect(within(funnel).getByText("Lost")).toBeTruthy();

    expect(screen.getByText("Nothing open.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Overdue" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Upcoming" })).toBeNull();
    expect(screen.queryByText("Called Ana about pricing")).toBeNull();
  });

  it("shows only the upcoming group when nothing is overdue", async () => {
    vi.mocked(api.dashboard.get).mockResolvedValue({
      ...payload,
      follow_ups: {
        ...payload.follow_ups,
        overdue: [],
        overdue_count: 0,
      },
    });
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Upcoming" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Overdue" })).toBeNull();
  });

  it("shows only the overdue group when nothing is upcoming", async () => {
    vi.mocked(api.dashboard.get).mockResolvedValue({
      ...payload,
      follow_ups: {
        ...payload.follow_ups,
        upcoming: [],
      },
    });
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Overdue" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Upcoming" })).toBeNull();
  });

  function moneySection(): HTMLElement {
    const section = screen
      .getByRole("heading", { name: "Money" })
      .closest("section");
    if (!section) {
      throw new Error("No Money section found");
    }
    return section as HTMLElement;
  }

  it("sits the Money section below the sales charts", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Money" });
    const money = moneySection();
    for (const chart of [
      panelSection("Revenue won per month"),
      panelSection("Deals won per month"),
    ]) {
      expect(
        chart.compareDocumentPosition(money) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeGreaterThan(0);
    }
  });

  it("holds both halves in the one Money section", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Money" });
    const money = moneySection();
    expect(money.querySelectorAll(".money-group")).toHaveLength(2);
    expect(money.querySelector(".money-customers")).toBeTruthy();
    expect(money.querySelector(".money-suppliers")).toBeTruthy();
  });

  it("opens the Money section with the cash flow chart above the two halves", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Money" });
    const money = moneySection();
    const chart = panelSection("Cash flow");

    // Straight under the Money heading, before both halves of the section.
    expect(money.children[1]).toBe(chart);
    for (const half of [".money-customers", ".money-suppliers"]) {
      const element = money.querySelector(half) as HTMLElement;
      expect(
        chart.compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeGreaterThan(0);
    }
  });

  it("draws the cash flow chart from the payload's figures", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Cash flow" });
    const chart = panelSection("Cash flow");
    // The 12 months of history and the three forecast month ends, the last
    // three labelled from the payload's own end dates.
    for (const label of ["Jan", "Dec", "Dec 31", "Jan 31", "Feb 28"]) {
      expect(within(chart).getByText(label), label).toBeTruthy();
    }
    // The band is off until the switch is flipped.
    const toggle = screen.getByRole("switch", {
      name: "Likely deals",
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
  });

  it("shows the three payables figures with their counts", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Money" });
    const money = moneySection();
    const suppliers = money.querySelector(".money-suppliers") as HTMLElement;
    const figures: [string, string, string][] = [
      ["Bills to pay", "$4,158", "6 bills"],
      ["Overdue", "$1,782", "3 bills"],
      ["Due in the next 30 days", "$1,200", "3 bills"],
    ];
    for (const [label, value, note] of figures) {
      const kpi = within(suppliers).getByText(label).closest("section");
      expect(kpi, label).toBeTruthy();
      expect(within(kpi as HTMLElement).getByText(value), label).toBeTruthy();
      expect(within(kpi as HTMLElement).getByText(note), label).toBeTruthy();
    }
  });

  it("lists the bills due soon, soonest first", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Bills due soon" });
    const rows = within(panelSection("Bills due soon")).getAllByRole(
      "listitem",
    );

    expect(rows.map((row) => row.textContent)).toEqual([
      "Cedar ContractorsJan 5, 2030$648",
      "Vantage SoftwareJan 15, 2030$352",
      "Riverview PropertyFeb 1, 2030$200",
    ]);
  });

  it("stacks one segment per category in the legend's six keys", async () => {
    renderDashboard();

    await screen.findByRole("heading", { name: "Spending by category" });
    const chart = panelSection("Spending by category");
    const legendKeys = Array.from(chart.querySelectorAll(".legend-item")).map(
      (item) => item.textContent,
    );
    expect(legendKeys).toEqual([
      "Software",
      "Contractors",
      "Travel",
      "Office",
      "Marketing",
      "Other",
    ]);

    const bars = chart.querySelectorAll(".spending-bar");
    expect(bars).toHaveLength(12);
    for (const bar of bars) {
      const keys = Array.from(bar.querySelectorAll(".spending-segment")).map(
        (segment) => segment.getAttribute("data-category"),
      );
      expect(keys).toEqual(legendKeys);
    }
  });

  it("says when nothing is due and moves the figures with the payload", async () => {
    vi.mocked(api.dashboard.get).mockResolvedValue({
      ...payload,
      payables: {
        unpaid: { total_cents: 100, count: 1 },
        overdue: { total_cents: 0, count: 0 },
        due_soon: { total_cents: 0, count: 0, rows: [] },
        spending: payload.payables.spending,
      },
    });
    renderDashboard();

    expect(
      await screen.findByText("Nothing is due in the next 30 days."),
    ).toBeTruthy();
    const money = moneySection();
    const suppliers = money.querySelector(".money-suppliers") as HTMLElement;
    expect(
      within(suppliers).getByText("Bills to pay").closest("section")
        ?.textContent,
    ).toContain("$1");
    expect(
      within(suppliers).getByText("Bills to pay").closest("section")
        ?.textContent,
    ).toContain("1 bill");
    expect(
      within(suppliers)
        .getByText("Overdue", { selector: ".kpi-label" })
        .closest("section")?.textContent,
    ).toContain("0 bills");
  });
});
