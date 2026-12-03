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
  it("holds the four report links in its tabs", async () => {
    renderAt("/accounting/profit-and-loss");

    // The wait crosses the Suspense boundary around <Routes>: the section's
    // chunk carries its shell and its report pages together.
    expect(
      await screen.findByRole("heading", { name: "Accounting" }),
    ).toBeTruthy();
    const tabs = screen.getByRole("navigation", {
      name: "Accounting sections",
    });
    for (const label of TAB_LABELS) {
      expect(within(tabs).getByRole("link", { name: label })).toBeTruthy();
    }
  });

  it("shows profit and loss with no Coming soon line and makes its reads", async () => {
    // The three reads leave fetch pending, so the assertion is the calls
    // themselves: the chart's window, the period and the one before it.
    const fetchSpy = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchSpy);

    renderAt("/accounting/profit-and-loss");

    // The wait crosses the Suspense boundary around <Routes>, before the
    // reads below are waited on.
    expect(
      await screen.findByRole("heading", { name: "Profit and loss" }),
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

  it("opens profit and loss for an unknown accounting path", async () => {
    renderAt("/accounting/nowhere");

    // The wait crosses the Suspense boundary around <Routes>: the redirect
    // lands on the section's chunk.
    expect(
      await screen.findByRole("heading", { name: "Profit and loss" }),
    ).toBeTruthy();
  });

  it("shows aged balances with no Coming soon line and makes its one read", async () => {
    // The read stays pending, so the assertion is the call itself: exactly
    // one, for today's customers view.
    const fetchSpy = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchSpy);

    renderAt("/accounting/aged-balances");

    // The wait crosses the Suspense boundary around <Routes>, before the
    // read below is waited on.
    expect(
      await screen.findByRole("heading", { name: "Aged balances" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(fetchSpy.mock.calls[0][0]).toMatch(
      /^\/api\/accounting\/aged-balances\?side=customers&day=\d{4}-\d{2}-\d{2}$/,
    );
    vi.unstubAllGlobals();
  });

  it("shows balance sheet with no Coming soon line and makes its one read", async () => {
    // The read stays pending, so the assertion is the call itself: exactly
    // one, for the day the page opened on — the entries behind a figure are
    // read only once one is clicked.
    const fetchSpy = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchSpy);

    renderAt("/accounting/balance-sheet");

    // The wait crosses the Suspense boundary around <Routes>, before the
    // read below is waited on.
    expect(
      await screen.findByRole("heading", { name: "Balance sheet" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(fetchSpy.mock.calls[0][0]).toMatch(
      /^\/api\/accounting\/balance-sheet\?day=\d{4}-\d{2}-\d{2}$/,
    );
    vi.unstubAllGlobals();
  });
});
