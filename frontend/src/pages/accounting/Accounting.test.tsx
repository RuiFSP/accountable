import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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

// Profit and loss is the report itself, and Aged balances is built, so only
// the one page still to come says plainly what it will show.
const PAGES = [
  {
    path: "/accounting/balance-sheet",
    title: "Balance sheet",
    willShow: "what the business owns and what it owes on a chosen day",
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

  it("shows profit and loss with no Coming soon line and makes its reads", async () => {
    // The three reads leave fetch pending, so the assertion is the calls
    // themselves: the chart's window, the period and the one before it.
    const fetchSpy = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchSpy);

    renderAt("/accounting/profit-and-loss");

    expect(
      screen.getByRole("heading", { name: "Profit and loss" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    for (const [path] of fetchSpy.mock.calls) {
      expect(path).toMatch(
        /^\/api\/accounting\/profit-and-loss\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/,
      );
    }
    vi.unstubAllGlobals();
  });

  it("opens profit and loss for an unknown accounting path", () => {
    renderAt("/accounting/nowhere");

    expect(
      screen.getByRole("heading", { name: "Profit and loss" }),
    ).toBeTruthy();
  });

  it("shows aged balances with no Coming soon line and makes its one read", async () => {
    // The read stays pending, so the assertion is the call itself: exactly
    // one, for today's customers view.
    const fetchSpy = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchSpy);

    renderAt("/accounting/aged-balances");

    expect(screen.getByRole("heading", { name: "Aged balances" })).toBeTruthy();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(fetchSpy.mock.calls[0][0]).toMatch(
      /^\/api\/accounting\/aged-balances\?side=customers&day=\d{4}-\d{2}-\d{2}$/,
    );
    vi.unstubAllGlobals();
  });

  it("makes no request of its own", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    for (const path of PAGES.map((page) => page.path)) {
      renderAt(path);
      cleanup();
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
