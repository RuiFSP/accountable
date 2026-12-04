import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInLocal, signOut } from "./lib/session";
import { type InvoiceDetail } from "./api/client";
import { invoicesApi } from "./api/invoices";
import { AppRoutes } from "./routes";

vi.mock("./api/invoices", () => ({
  invoicesApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    issue: vi.fn(),
    void: vi.fn(),
    recordPayment: vi.fn(),
    deletePayment: vi.fn(),
  },
  downloadPdf: vi.fn(),
}));

/** Sign in the way the screen does, then leave fetch alone for the pages. */
async function signInForTests(): Promise<void> {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        token: "local-token",
        email: "alex@brightloop.example",
      }),
    }),
  );
  await signInLocal("alex");
  vi.unstubAllGlobals();
}

afterEach(cleanup);

beforeEach(async () => {
  await signInForTests();
});

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function invoiceAt(id: number): InvoiceDetail {
  return {
    id,
    number: `INV-000${id}`,
    deal_id: 1,
    quote_id: null,
    organization_id: 7,
    deal_name: "Store rollout",
    organization_name: "Northwind Traders",
    status: "issued",
    issue_date: "2026-11-01",
    due_date: "2026-12-01",
    subtotal_cents: 100_000,
    tax_label: "Sales tax",
    tax_rate_thousandths: 8875,
    tax_cents: 8_875,
    total_cents: 108_875,
    paid_cents: 0,
    balance_cents: 108_875,
    bill_to_name: null,
    bill_to_address: null,
    bill_to_contact_name: null,
    bill_to_contact_email: null,
    lines: [],
    payments: [],
  };
}

describe("signed out", () => {
  it("shows the sign-in screen with no top bar at any address", async () => {
    for (const path of [
      "/",
      "/contacts/5",
      "/settings",
      "/money/quotes/1",
      "/nowhere",
    ]) {
      signOut();
      renderAt(path);

      expect(
        await screen.findByRole("heading", { name: "Accountable" }),
        path,
      ).toBeTruthy();
      expect(screen.queryByRole("navigation"), path).toBeNull();
      expect(
        screen.queryByRole("button", { name: "New deal" }),
        path,
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Copilot" }),
        path,
      ).toBeNull();
      cleanup();
    }
  });
});

describe("app shell", () => {
  it("lands on the dashboard with links to every section", async () => {
    renderAt("/");

    // The wait crosses the Suspense boundary around <Routes>: the section's
    // chunk has to arrive before the dashboard's heading can.
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeTruthy();
    for (const label of [
      "Dashboard",
      "Organizations",
      "Contacts",
      "Deals",
      "Products",
      "Pipeline",
      "Money",
      "Accounting",
    ]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
  });

  it("opens the Money tabs from its section link", async () => {
    renderAt("/money");

    // The wait crosses the Suspense boundary around <Routes>: the money
    // section's chunk carries the tabs and the page under them together.
    expect(await screen.findByRole("heading", { name: "Quotes" })).toBeTruthy();
    for (const label of ["Quotes", "Invoices", "Bills"]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
  });

  it("opens Quotes for an unknown Money tab", async () => {
    renderAt("/money/nowhere");

    // The wait crosses the Suspense boundary around <Routes>, redirect and
    // section chunk together.
    expect(await screen.findByRole("heading", { name: "Quotes" })).toBeTruthy();
  });

  it("opens an invoice's page under /money/invoices/:id", async () => {
    vi.mocked(invoicesApi.get).mockResolvedValue(invoiceAt(4));

    renderAt("/money/invoices/4");

    expect(
      await screen.findByRole("heading", { name: "INV-0004" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Quotes" })).toBeNull();
  });

  it("holds the search box in the top bar, between the nav and the actions", () => {
    renderAt("/");

    const topbar = screen.getByRole("banner");
    const search = within(topbar).getByRole("textbox", { name: "Search" });
    const nav = within(topbar).getByRole("navigation");
    const actions = within(topbar).getByRole("button", { name: "New deal" });

    expect(
      nav.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeGreaterThan(0);
    expect(
      search.compareDocumentPosition(actions) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeGreaterThan(0);
  });

  it("holds the Copilot button in the top bar, in the actions before the menu", () => {
    renderAt("/");

    const topbar = screen.getByRole("banner");
    const copilot = within(topbar).getByRole("button", { name: "Copilot" });
    const menu = within(topbar).getByRole("button", {
      name: "alex@brightloop.example",
    });
    const newDeal = within(topbar).getByRole("button", { name: "New deal" });

    expect(
      copilot.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeGreaterThan(0);
    expect(
      copilot.compareDocumentPosition(newDeal) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeGreaterThan(0);
  });

  it("shows a section when its link is clicked", async () => {
    renderAt("/");

    fireEvent.click(screen.getByRole("link", { name: "Organizations" }));

    // The wait crosses the Suspense boundary around <Routes>: the click only
    // asks for the organizations chunk, the shell never remounts.
    expect(
      await screen.findByRole("heading", { name: "Organizations" }),
    ).toBeTruthy();
  });

  it("sends unknown paths to the dashboard", async () => {
    renderAt("/nowhere");

    // The wait crosses the Suspense boundary around <Routes>: the redirect
    // lands on the dashboard's chunk.
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeTruthy();
  });
});

describe("user menu", () => {
  const topBarPaths = [
    "/",
    "/organizations",
    "/contacts",
    "/deals",
    "/products",
    "/pipeline",
    "/money",
    "/money/quotes",
    "/money/invoices",
    "/money/bills",
    "/settings",
    "/organizations/1",
    "/contacts/1",
    "/deals/1",
    "/money/quotes/1",
  ];

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("holds the nav, the search box and the menu, and no dark-mode switch, on every page", () => {
    for (const path of topBarPaths) {
      renderAt(path);

      const topbar = screen.getByRole("banner");
      expect(within(topbar).getByRole("navigation"), path).toBeTruthy();
      expect(
        within(topbar).getByRole("textbox", { name: "Search" }),
        path,
      ).toBeTruthy();
      expect(
        within(topbar).getByRole("button", { name: "alex@brightloop.example" }),
        path,
      ).toBeTruthy();
      expect(
        screen.queryByRole("switch", { name: "Dark mode" }),
        path,
      ).toBeNull();
      expect(
        within(topbar).queryByRole("link", { name: "Settings" }),
        path,
      ).toBeNull();
      cleanup();
    }
  });

  it("opens the Settings page from the menu", async () => {
    renderAt("/");

    fireEvent.click(
      screen.getByRole("button", { name: "alex@brightloop.example" }),
    );
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));

    // The wait crosses the Suspense boundary around <Routes>: Settings loads
    // behind the menu's link like any other page.
    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("applies the theme chosen from the menu, then closes", () => {
    renderAt("/");

    fireEvent.click(
      screen.getByRole("button", { name: "alex@brightloop.example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Dark$/ }));

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });
});
