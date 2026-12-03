import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInLocal, signOut } from "./lib/session";
import { AppRoutes } from "./routes";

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

describe("the loading boundary", () => {
  it("holds the shell on screen while the section's chunk arrives", async () => {
    renderAt("/money/quotes");

    // All read synchronously, before this test's first await: the boundary
    // sits inside <main>, so the shell is on the first render, and the line
    // holds only while the money section's import is unresolved — an
    // import's promise cannot run while this stack is still executing.
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("navigation")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Search" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "alex@brightloop.example" }),
    ).toBeTruthy();
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Quotes" })).toBeNull();

    // The wait crosses the Suspense boundary around <Routes>: the Quotes
    // heading lands where the line stood once the section's chunk arrives.
    expect(await screen.findByRole("heading", { name: "Quotes" })).toBeTruthy();
  });

  it("shows the sign-in screen with nothing behind it", async () => {
    signOut();
    renderAt("/");

    // The sign-in screen is in the first load: signed out, nothing behind
    // SignedIn ever starts, so there is no section heading and no Loading…
    // line to cross a boundary for.
    expect(
      await screen.findByRole("heading", { name: "Accountable" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    expect(screen.queryByText("Loading…")).toBeNull();
  });
});
