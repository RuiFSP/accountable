import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgedBalancesPayload } from "../../api/accounting";
import { isoToday } from "../../lib/dates";
import { AGING_BUCKETS, AGING_COLORS } from "../../lib/invoice";
import AgedBalances from "./AgedBalances";

/**
 * jsdom has no layout to measure, so each bar's container reports one fixed
 * size and Recharts draws its real SVG instead of waiting for a resize.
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

const payload: AgedBalancesPayload = {
  side: "customers",
  day: "2026-06-15",
  rows: [
    {
      organization_id: 7,
      organization: "Haven Ltd",
      buckets: [
        { bucket: "not yet due", cents: 5_000 },
        { bucket: "1 to 30", cents: 0 },
        { bucket: "31 to 60", cents: 0 },
        { bucket: "61 to 90", cents: 0 },
        { bucket: "over 90", cents: 8_000 },
      ],
      total_cents: 13_000,
      documents: [
        {
          kind: "invoice",
          id: 20,
          number: "INV-0020",
          due_date: "2026-03-16",
          days_past_due: 91,
          balance_cents: 8_000,
          path: "/money/invoices/20",
        },
        {
          kind: "invoice",
          id: 40,
          number: "INV-0040",
          due_date: "2026-06-20",
          days_past_due: null,
          balance_cents: 5_000,
          path: "/money/invoices/40",
        },
      ],
    },
    {
      organization_id: 9,
      organization: "Juniper Labs",
      buckets: [
        { bucket: "not yet due", cents: 10_000 },
        { bucket: "1 to 30", cents: 0 },
        { bucket: "31 to 60", cents: 0 },
        { bucket: "61 to 90", cents: 0 },
        { bucket: "over 90", cents: 0 },
      ],
      total_cents: 10_000,
      documents: [
        {
          kind: "invoice",
          id: 515,
          number: "INV-0515",
          due_date: "2026-06-20",
          days_past_due: null,
          balance_cents: 10_000,
          path: "/money/invoices/515",
        },
      ],
    },
  ],
  totals: {
    buckets: [
      { bucket: "not yet due", cents: 15_000 },
      { bucket: "1 to 30", cents: 0 },
      { bucket: "31 to 60", cents: 0 },
      { bucket: "61 to 90", cents: 0 },
      { bucket: "over 90", cents: 8_000 },
    ],
    total_cents: 23_000,
  },
};

const emptyPayload: AgedBalancesPayload = {
  side: "customers",
  day: "2026-06-15",
  rows: [],
  totals: {
    buckets: payload.totals.buckets.map((part) => ({ ...part, cents: 0 })),
    total_cents: 0,
  },
};

/** The address the jump link moves to, so the URL can change under a page
 * that is already mounted — the rule the query string lives by. */
const JUMP = "/accounting/aged-balances?side=suppliers&day=2026-06-15";

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.search}</p>;
}

function renderAt(search: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/accounting/aged-balances${search}`]}>
        <Link to={JUMP} data-testid="jump">
          Jump
        </Link>
        <LocationProbe />
        <Routes>
          <Route path="/accounting/aged-balances" element={<AgedBalances />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The read stubbed, counting and answering with this reply. The reply
 * carries the day the request asked for — the route reads the day it is given
 * — unless the reply names its own day, which is how a day ahead of the
 * books' clock comes back as the books' day (accounting decision 22). */
function stubFetch(reply: unknown, ok = true, echoDay = true) {
  const mocked = vi.fn().mockImplementation((input: string | URL | Request) => {
    const asked = new URL(String(input), "http://localhost").searchParams;
    const body =
      echoDay && asked.get("day") && typeof reply === "object" && reply !== null
        ? { ...(reply as Record<string, unknown>), day: asked.get("day") }
        : reply;
    return Promise.resolve({
      ok,
      status: ok ? 200 : 500,
      json: async () => body,
    });
  });
  vi.stubGlobal("fetch", mocked);
  return mocked;
}

/** "$1,234" as the cents it stands for. */
function money(text: string | null): number {
  const digits = (text ?? "").replace(/[^0-9.]/g, "");
  const [dollars = "0", fraction = ""] = digits.split(".");
  return Number(dollars) * 100 + Number((fraction + "00").slice(0, 2));
}

/** The three cells of the row a control sits in. */
function rowOf(control: Element): Element[] {
  const cells = control.closest("tr")?.querySelectorAll("td");
  return cells ? Array.from(cells) : [];
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});

describe("the Aged balances page", () => {
  it("shows the rows in the reply's order with their totals", async () => {
    stubFetch(payload);

    renderAt("");

    const toggles = await screen.findAllByRole("button");
    expect(toggles.map((toggle) => toggle.textContent)).toEqual([
      "Haven Ltd",
      "Juniper Labs",
    ]);
    expect(rowOf(toggles[0])[2].textContent).toBe("$130");
    expect(rowOf(toggles[1])[2].textContent).toBe("$100");
  });

  it("names the five totals above the table and adds them up at the foot", async () => {
    stubFetch(payload);

    renderAt("");
    await screen.findByRole("button", { name: "Haven Ltd" });

    const parts = Array.from(document.querySelectorAll(".aged-strip li"));
    expect(parts).toHaveLength(AGING_BUCKETS.length);
    // A dot, the bucket's own name and its figure — never the color alone —
    // and the dot wears that bucket's own place in the ramp, so the ramp on
    // the strip is pinned rather than only the names over it.
    const named = parts.map((part, index) => {
      const dot = part.querySelector(".chip-dot");
      expect(dot).toBeTruthy();
      expect((dot as HTMLElement).style.background).toBe(
        AGING_COLORS[AGING_BUCKETS[index]],
      );
      return part.children[1].textContent;
    });
    expect(named).toEqual([...AGING_BUCKETS]);

    const strip = parts.reduce(
      (total, part) =>
        total + money(part.querySelector(".num")?.textContent ?? ""),
      0,
    );
    const foot = money(
      document.querySelector(".aged-table tfoot .num")?.textContent ?? "",
    );
    expect(strip).toBe(foot);
    expect(strip).toBe(payload.totals.total_cents);
    // And the rows behind them add up to the same figure.
    const rows = await screen.findAllByRole("button");
    const listed = rows.reduce(
      (total, toggle) => total + money(rowOf(toggle)[2].textContent),
      0,
    );
    expect(listed).toBe(payload.totals.total_cents);
  });

  it("writes the side and the day to the URL and reads them back", async () => {
    const fetchSpy = stubFetch(payload);

    renderAt("");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(fetchSpy.mock.calls[0][0]).toBe(
      `/api/accounting/aged-balances?side=customers&day=${isoToday()}`,
    );

    // The switch writes the side and re-reads...
    fireEvent.click(screen.getByRole("radio", { name: "Suppliers" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy.mock.calls[1][0]).toBe(
      `/api/accounting/aged-balances?side=suppliers&day=${isoToday()}`,
    );
    expect(screen.getByTestId("location").textContent).toBe(
      `?side=suppliers&day=${isoToday()}`,
    );

    // ...and the date writes the day and re-reads, keeping the side.
    fireEvent.change(screen.getByLabelText("As of"), {
      target: { value: "2026-06-15" },
    });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    expect(fetchSpy.mock.calls[2][0]).toBe(
      "/api/accounting/aged-balances?side=suppliers&day=2026-06-15",
    );
    expect((screen.getByLabelText("As of") as HTMLInputElement).value).toBe(
      "2026-06-15",
    );
  });

  it("re-reads when the query string changes under the mounted page", async () => {
    const fetchSpy = stubFetch(payload);

    renderAt("");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // The same address with a different pair on it: no remount, and the page
    // takes the new view and the new day from the location.
    fireEvent.click(screen.getByTestId("jump"));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy.mock.calls[1][0]).toBe(
      JUMP.replace("/accounting", "/api/accounting"),
    );
    expect(
      (screen.getByRole("radio", { name: "Suppliers" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect((screen.getByLabelText("As of") as HTMLInputElement).value).toBe(
      "2026-06-15",
    );
  });

  it.each([
    ["an unknown side", "?side=both"],
    ["a day still to come", "?day=2099-01-01"],
    ["a day that is not a date", "?day=banana"],
    ["a day the calendar does not hold", "?day=2026-02-30"],
  ])("falls back to customers and today for %s", async (_why, search) => {
    const fetchSpy = stubFetch(payload);

    renderAt(search);

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(fetchSpy.mock.calls[0][0]).toBe(
      `/api/accounting/aged-balances?side=customers&day=${isoToday()}`,
    );
    expect(
      (screen.getByRole("radio", { name: "Customers" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect((screen.getByLabelText("As of") as HTMLInputElement).value).toBe(
      isoToday(),
    );
  });

  it("shows the day the books read, not the one the reader's clock sent", async () => {
    // A reader whose local day runs ahead sends today, the route reads it as
    // today and says which day that was: the field follows the reply, so the
    // figures on the table and the day above them always agree
    // (accounting decision 22).
    stubFetch({ ...payload, day: "2026-06-14" }, true, false);

    renderAt("");

    await screen.findByRole("button", { name: "Haven Ltd" });
    expect((screen.getByLabelText("As of") as HTMLInputElement).value).toBe(
      "2026-06-14",
    );
  });

  it("keeps two organizations sharing a name apart", async () => {
    // Nothing stops two organizations having the same name, so a row is
    // keyed and opened by its id: the name alone would open both at once.
    stubFetch({
      ...payload,
      rows: [
        {
          ...payload.rows[0],
          organization: "Twin Trading",
          organization_id: 91,
        },
        {
          ...payload.rows[1],
          organization: "Twin Trading",
          organization_id: 92,
        },
      ],
    });

    renderAt("");

    const toggles = await screen.findAllByRole("button", {
      name: "Twin Trading",
    });
    expect(toggles).toHaveLength(2);

    fireEvent.click(toggles[0]);
    expect(toggles[0].getAttribute("aria-expanded")).toBe("true");
    expect(toggles[1].getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("link", { name: "INV-0020" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "INV-0515" })).toBeNull();

    fireEvent.click(toggles[1]);
    expect(toggles[0].getAttribute("aria-expanded")).toBe("false");
    expect(toggles[1].getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("link", { name: "INV-0020" })).toBeNull();
    expect(screen.getByRole("link", { name: "INV-0515" })).toBeTruthy();
  });

  it("opens a row's documents in place and closes it again", async () => {
    stubFetch(payload);

    renderAt("");
    const toggle = await screen.findByRole("button", { name: "Haven Ltd" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "INV-0020" })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const link = screen.getByRole("link", { name: "INV-0020" });
    expect(link.getAttribute("href")).toBe("/money/invoices/20");
    expect(screen.getByText("91 days past due")).toBeTruthy();
    // Both documents on the row, and the one not yet due says so.
    expect(screen.getByRole("link", { name: "INV-0040" })).toBeTruthy();
    expect(screen.getByText("Not yet due")).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "INV-0020" })).toBeNull();
  });

  it("says Loading… while the read is pending", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));

    renderAt("");

    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("reports a failed read plainly", async () => {
    stubFetch({}, false);

    renderAt("");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load the aged balances.");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says plainly when nothing is outstanding", async () => {
    stubFetch(emptyPayload);

    renderAt("");

    expect(
      await screen.findByText("No money is outstanding on this day."),
    ).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
  });

  it("reads only: one request, no write, nothing coming soon", async () => {
    const fetchSpy = stubFetch(payload);

    renderAt("");
    await screen.findByRole("button", { name: "Juniper Labs" });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // The one request on the page is a plain GET with no body of its own, and
    // there is no control here that would post, change or delete anything.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const init = fetchSpy.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.body).toBeUndefined();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /save|delete|add|new/i }),
    ).toBeNull();
  });
});
