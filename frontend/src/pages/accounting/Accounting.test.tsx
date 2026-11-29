import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInLocal } from "../../lib/session";
import { AppRoutes } from "../../routes";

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

const PAGES = [
  {
    path: "/accounting/profit-and-loss",
    title: "Profit and loss",
    willShow: "the revenue and the expenses over a period",
  },
  {
    path: "/accounting/balance-sheet",
    title: "Balance sheet",
    willShow: "what the business owns and what it owes on a chosen day",
  },
  {
    path: "/accounting/journal",
    title: "Journal",
    willShow: "every entry in date order",
  },
  {
    path: "/accounting/aged-balances",
    title: "Aged balances",
    willShow: "what customers owe the business",
  },
];

const TAB_LABELS = [
  "Profit and loss",
  "Balance sheet",
  "Journal",
  "Aged balances",
];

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

afterEach(cleanup);

beforeEach(async () => {
  await signInForTests();
});

describe("the accounting section", () => {
  it("holds the four report links in its tabs", () => {
    renderAt("/accounting/profit-and-loss");

    expect(screen.getByRole("heading", { name: "Accounting" })).toBeTruthy();
    const tabs = screen.getByRole("navigation", {
      name: "Accounting sections",
    });
    for (const label of TAB_LABELS) {
      expect(within(tabs).getByRole("link", { name: label })).toBeTruthy();
    }
  });

  it.each(PAGES)(
    "shows $title and plainly what it will show",
    ({ path, title, willShow }) => {
      renderAt(path);

      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
      expect(screen.getByText(new RegExp(willShow))).toBeTruthy();
    },
  );

  it("opens profit and loss for an unknown accounting path", () => {
    renderAt("/accounting/nowhere");

    expect(
      screen.getByRole("heading", { name: "Profit and loss" }),
    ).toBeTruthy();
  });

  it("makes no request of its own", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    for (const path of ["/accounting", ...PAGES.map((page) => page.path)]) {
      renderAt(path);
      cleanup();
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
