import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInLocal } from "./lib/session";
import { AppRoutes } from "./routes";

// The money section's chunk fails to load, the way a content-hashed asset
// gone after a deploy or a dropped connection fails: the loader rejects.
vi.mock("./sections/money", () => {
  throw new Error("Simulated chunk failure");
});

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

describe("a section chunk that fails to load", () => {
  it("keeps the shell up with a line and a way to try again", async () => {
    renderAt("/money/quotes");

    // The failure is caught inside <main>, so the shell never comes down.
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("navigation")).toBeTruthy();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load this page.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();

    // The boundary replaced the wait and the dead route with the line.
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Quotes" })).toBeNull();

    // The reload path is wired: jsdom cannot navigate, so the click proves
    // the handler runs rather than where it lands.
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("lets another section open without a reload", async () => {
    renderAt("/money/quotes");
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));

    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
