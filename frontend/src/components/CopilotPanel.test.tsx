/** The panel: the button that opens it with the conversation kept across
 * its closing, each tool as a step, a write that waits for its confirmation
 * and the sentences every failure ends in (the plan's Proof). */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { turn, type CopilotMessage, type CopilotReply } from "../api/copilot";
import {
  api,
  type Deal,
  type InvoiceDetail,
  type StageMoveResult,
} from "../api/client";
import { invoicesApi } from "../api/invoices";
import { AppRoutes } from "../routes";
import {
  MAX_ROUNDS,
  NOT_RUN,
  ROUND_CAP,
  useCopilot,
  type CopilotConversation,
} from "../lib/copilot";
import { signInLocal } from "../lib/session";
import CopilotPanel from "./CopilotPanel";

vi.mock("../api/client", () => ({
  api: {
    organizations: { list: vi.fn() },
    contacts: { list: vi.fn() },
    deals: { list: vi.fn(), move: vi.fn(), create: vi.fn(), update: vi.fn() },
    products: { list: vi.fn() },
    quotes: {
      list: vi.fn(),
      send: vi.fn(),
      decline: vi.fn(),
      accept: vi.fn(),
    },
    bills: {
      list: vi.fn(),
      get: vi.fn(),
      markPaid: vi.fn(),
      markUnpaid: vi.fn(),
    },
    activities: { list: vi.fn(), create: vi.fn() },
    accounting: { profitAndLoss: vi.fn() },
    settings: {
      get: vi.fn(),
      save: vi.fn(),
      saveLogo: vi.fn(),
      removeLogo: vi.fn(),
    },
    dashboard: { get: vi.fn() },
    search: { find: vi.fn() },
  },
  logoDataUrl: vi.fn(),
}));

vi.mock("../api/invoices", () => ({
  invoicesApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    recordPayment: vi.fn(),
    deletePayment: vi.fn(),
  },
  downloadPdf: vi.fn(),
}));

vi.mock("../api/accounting", () => ({
  accountingApi: {
    balance: vi.fn(),
    months: vi.fn(),
    entries: vi.fn(),
    agedBalances: vi.fn(),
    balanceSheet: vi.fn(),
  },
}));

vi.mock("../api/copilot", () => ({ turn: vi.fn() }));

const deal: Deal = {
  id: 5,
  name: "Store rollout",
  organization_id: 7,
  contact_id: 1,
  stage: "Proposal",
  value_cents: 120_000,
  probability: 50,
  close_date: "2027-03-01",
  position: 0,
};

const moveResult = {
  deal: { ...deal, stage: "Negotiation" },
  totals: {
    board: { value_cents: 0, expected_cents: 0, count: 0 },
    columns: {},
  },
} as StageMoveResult;

const invoiceDetail: InvoiceDetail = {
  id: 9,
  number: "INV-0009",
  deal_id: 5,
  quote_id: null,
  organization_id: 7,
  deal_name: "Store rollout",
  organization_name: "Northwind Traders",
  status: "issued",
  issue_date: "2026-05-04",
  due_date: "2026-06-03",
  subtotal_cents: 100_000,
  tax_label: "Sales tax",
  tax_rate_thousandths: 8875,
  tax_cents: 8_875,
  total_cents: 108_875,
  paid_cents: 5_000,
  balance_cents: 103_875,
  bill_to_name: null,
  bill_to_address: null,
  bill_to_contact_name: null,
  bill_to_contact_email: null,
  lines: [],
  payments: [],
};

function Panel({ onClose }: { onClose: () => void }) {
  const conversation: CopilotConversation = useCopilot();
  return <CopilotPanel conversation={conversation} onClose={onClose} />;
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <Panel onClose={onClose} />
    </QueryClientProvider>,
  );
  return { queryClient, onClose };
}

function ask(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Ask the Copilot" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

function turnReply(content: string) {
  return { message: { role: "assistant" as const, content } };
}

function toolTurn(name: string, args: Record<string, unknown>, id = "call_1") {
  return {
    message: {
      role: "assistant" as const,
      content: null,
      tool_calls: [{ id, name, arguments: args }],
    },
  };
}

/** The chat contract every posted turn must hold for the model's API to
 * accept it: each tool call gets its result before the conversation moves
 * on, and no two assistant messages sit in a row (review finding 1). */
function contractProblem(messages: CopilotMessage[]): string | null {
  const pending = new Set<string>();
  let previous: string | null = null;
  for (const message of messages) {
    if (message.role === "tool") {
      if (!message.tool_call_id || !pending.delete(message.tool_call_id)) {
        return `a result for a call that was never made: ${message.tool_call_id}`;
      }
      previous = "tool";
      continue;
    }
    if (pending.size > 0) {
      return `calls with no result: ${[...pending].join(", ")}`;
    }
    if (message.role === "assistant" && previous === "assistant") {
      return "two assistant messages in a row";
    }
    for (const call of message.tool_calls ?? []) {
      pending.add(call.id);
    }
    previous = message.role;
  }
  return pending.size > 0
    ? `calls with no result: ${[...pending].join(", ")}`
    : null;
}

/** The conversation the panel posted with its most recent turn. */
function lastPosted(): CopilotMessage[] {
  const calls = vi.mocked(turn).mock.calls;
  return calls[calls.length - 1][0];
}

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
  // Every list_deals reads the notes beside the deals.
  vi.mocked(api.activities.list).mockResolvedValue([]);
});

describe("the panel's conversation", () => {
  it("posts the conversation, shows each tool step and then the answer", async () => {
    vi.mocked(turn)
      .mockResolvedValueOnce(toolTurn("list_deals", { stage: "Proposal" }))
      .mockResolvedValueOnce(turnReply("One deal is in Proposal."));
    vi.mocked(api.deals.list).mockResolvedValue([deal]);
    renderPanel();

    ask("Which deals are in Proposal?");

    expect(await screen.findByText("list_deals")).toBeTruthy();
    await screen.findByText("One deal is in Proposal.");
    expect(screen.getByText(/#5 Store rollout/)).toBeTruthy();
    expect(screen.queryByText("Loading…")).toBeNull();

    expect(turn).toHaveBeenCalledTimes(2);
    const asked = vi.mocked(turn).mock.calls.map((call) => call[0]);
    expect(asked[0].at(-1)).toEqual({
      role: "user",
      content: "Which deals are in Proposal?",
    });
    expect(asked[1].at(-1)).toMatchObject({
      role: "tool",
      name: "list_deals",
      tool_call_id: "call_1",
      content: expect.stringContaining("#5 Store rollout"),
    });
  });

  it("renders an answer as plain text, links and images included", async () => {
    vi.mocked(turn).mockResolvedValue(
      turnReply(
        "See https://example.com/before <img src=x> and [this](http://evil.example).",
      ),
    );
    renderPanel();

    ask("Anything at all?");
    await screen.findByText(/example\.com/);

    const dialog = screen.getByRole("dialog", { name: "Copilot" });
    expect(dialog.querySelector("a")).toBeNull();
    expect(dialog.querySelector("img")).toBeNull();
    expect(dialog.textContent).toContain("<img src=x>");
    expect(dialog.textContent).toContain("[this](http://evil.example)");
  });

  it("shows the muted Loading… line while a turn runs", async () => {
    const held: { resolve?: (reply: CopilotReply) => void } = {};
    vi.mocked(turn).mockImplementation(
      () =>
        new Promise<CopilotReply>((resolve) => {
          held.resolve = resolve;
        }),
    );
    renderPanel();

    ask("How are we doing?");

    expect(await screen.findByText("Loading…")).toBeTruthy();
    held.resolve?.({ message: { role: "assistant", content: "Fine." } });
    await screen.findByText("Fine.");
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("lands a route failure on the error line, with no stack", async () => {
    vi.mocked(turn).mockRejectedValue(
      new Error("The Copilot has no model key. Add OPENROUTER_API_KEY."),
    );
    renderPanel();

    ask("Hello?");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "The Copilot has no model key. Add OPENROUTER_API_KEY.",
    );
    expect(alert.textContent).not.toContain("at ");
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(turn).toHaveBeenCalledTimes(1);
  });

  it("answers plainly for a tool name it does not hold, and leaves a conversation the model accepts", async () => {
    vi.mocked(turn).mockResolvedValueOnce({
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "call_1", name: "delete_everything", arguments: {} },
          { id: "call_2", name: "list_deals", arguments: {} },
        ],
      },
    });
    renderPanel();

    ask("Delete everything");

    await screen.findByText(
      'I have no tool called "delete_everything", so I can\'t do that.',
    );
    // Every call in the reply gets its result — the refusal for the one
    // with no handler, "not run" for the one behind it — and the exchange
    // stops there: one turn, and no write at all (copilot decision 3).
    expect(screen.getByText(NOT_RUN)).toBeTruthy();
    expect(turn).toHaveBeenCalledTimes(1);
    expect(api.deals.move).not.toHaveBeenCalled();

    // The next question is posted with a history in which every call has
    // its result, so the model's API accepts it (review finding 1).
    vi.mocked(turn).mockResolvedValue(turnReply("One thing at a time."));
    ask("Then just the deals.");
    await screen.findByText("One thing at a time.");
    expect(contractProblem(lastPosted())).toBeNull();
  });

  it("ends at the round cap with its plain sentence, and stays askable", async () => {
    vi.mocked(turn).mockResolvedValue(toolTurn("list_deals", {}));
    vi.mocked(api.deals.list).mockResolvedValue([]);
    renderPanel();

    ask("Keep going");

    await screen.findByText(ROUND_CAP);
    expect(turn).toHaveBeenCalledTimes(MAX_ROUNDS + 1);
    expect(screen.queryByText("Loading…")).toBeNull();

    // The cap never stores a reply's calls without their results: the next
    // question goes out with a history the model's API accepts (the cap's
    // old shape did not — review finding 1).
    vi.mocked(turn).mockResolvedValue(turnReply("A fresh answer."));
    ask("And with fewer steps?");
    await screen.findByText("A fresh answer.");
    expect(contractProblem(lastPosted())).toBeNull();
  });
});

describe("one confirmation per write", () => {
  it("waits for Confirm: no call before, exactly one and its invalidations after", async () => {
    vi.mocked(turn)
      .mockResolvedValueOnce(
        toolTurn("move_deal", { deal_id: 5, stage: "Negotiation" }),
      )
      .mockResolvedValueOnce(turnReply("Done."));
    vi.mocked(api.deals.move).mockResolvedValue(moveResult);
    const { queryClient } = renderPanel();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    ask("Move the Store rollout deal to Negotiation");

    const confirm = await screen.findByRole("button", { name: "Confirm" });
    expect(screen.getByText("Move deal #5 to Negotiation.")).toBeTruthy();
    expect(api.deals.move).not.toHaveBeenCalled();

    fireEvent.click(confirm);

    await screen.findByText("Done.");
    expect(api.deals.move).toHaveBeenCalledTimes(1);
    expect(api.deals.move).toHaveBeenCalledWith(5, { stage: "Negotiation" });
    // The page behind settles on what the server stored (AGENTS: every
    // write settles on the server's copy).
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["deals"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["activities"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["dashboard"] });
  });

  it("settles the record's own page key when the write names one", async () => {
    vi.mocked(turn)
      .mockResolvedValueOnce(
        toolTurn("record_payment", {
          invoice_id: 9,
          amount_cents: 5_000,
          paid_on: "2026-12-03",
          method: "card",
        }),
      )
      .mockResolvedValueOnce(turnReply("Recorded."));
    vi.mocked(invoicesApi.recordPayment).mockResolvedValue(invoiceDetail);
    const { queryClient } = renderPanel();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    ask("Record $50 on invoice 9");

    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));

    await screen.findByText("Recorded.");
    expect(invoicesApi.recordPayment).toHaveBeenCalledTimes(1);
    // The invoice page is keyed ["invoice", invoiceId], which the list keys
    // alone do not match: the keys worked out from the call settle it too
    // (review finding 3).
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["invoice", 9] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["invoices"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["deals"] });
  });

  it("records a decline without calling the write, and the talk goes on", async () => {
    vi.mocked(turn)
      .mockResolvedValueOnce(
        toolTurn("move_deal", { deal_id: 5, stage: "Lost" }),
      )
      .mockResolvedValueOnce(turnReply("Nothing changed."));
    renderPanel();

    ask("Lose the Store rollout deal");

    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));

    await screen.findByText("Nothing changed.");
    expect(api.deals.move).not.toHaveBeenCalled();
    expect(screen.getByText("The user declined.")).toBeTruthy();
    const asked = vi.mocked(turn).mock.calls.map((call) => call[0]);
    expect(asked[1].at(-1)).toMatchObject({
      role: "tool",
      content: "The user declined.",
    });
  });

  it("stops the turn with the API's sentence when a confirmed write fails", async () => {
    vi.mocked(turn).mockResolvedValueOnce({
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_1",
            name: "move_deal",
            arguments: { deal_id: 999, stage: "Won" },
          },
          { id: "call_2", name: "list_deals", arguments: {} },
        ],
      },
    });
    vi.mocked(api.deals.move).mockRejectedValue(new Error("Deal not found."));
    renderPanel();

    ask("Win the missing deal");

    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Deal not found.")).toBeTruthy();
    // The call behind the failed one never ran and says so; no retry and no
    // next turn: the sentence is on the step and stops here.
    expect(screen.getByText(NOT_RUN)).toBeTruthy();
    expect(turn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(
      screen.getByText("move_deal").closest(".copilot-step-failed"),
    ).toBeTruthy();

    // The next question carries a history in which every call has a result.
    vi.mocked(turn).mockResolvedValue(turnReply("Nothing else was run."));
    ask("And the other call?");
    await screen.findByText("Nothing else was run.");
    expect(contractProblem(lastPosted())).toBeNull();
  });

  it("refuses a write with bad arguments and lets the model try again", async () => {
    vi.mocked(turn)
      .mockResolvedValueOnce(toolTurn("move_deal", { stage: "Negotiation" }))
      .mockResolvedValueOnce(turnReply("Which deal do you mean?"));
    renderPanel();

    ask("Move a deal");

    expect(await screen.findByText("A deal needs its deal_id.")).toBeTruthy();
    expect(api.deals.move).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    // The refusal goes back to the model as the step's result.
    await screen.findByText("Which deal do you mean?");
    expect(turn).toHaveBeenCalledTimes(2);
  });
});

describe("opening from the top bar", () => {
  function At() {
    const location = useLocation();
    return <div data-testid="at">{location.pathname}</div>;
  }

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

  function renderShell() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/products"]}>
          <AppRoutes />
          <At />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("opens over the page, leaves the URL alone and keeps the talk", async () => {
    vi.mocked(api.products.list).mockResolvedValue([]);
    vi.mocked(turn).mockResolvedValue(turnReply("Two deals close this month."));
    await signInForTests();
    renderShell();

    fireEvent.click(screen.getByRole("button", { name: "Copilot" }));

    expect(await screen.findByRole("dialog", { name: "Copilot" })).toBeTruthy();
    expect(screen.getByTestId("at").textContent).toBe("/products");

    ask("Which deals are closing this month?");
    await screen.findByText("Two deals close this month.");

    // Escape closes the panel and keeps the conversation.
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Copilot" })).toBeNull(),
    );
    expect(screen.getByTestId("at").textContent).toBe("/products");

    fireEvent.click(screen.getByRole("button", { name: "Copilot" }));
    expect(await screen.findByText("Two deals close this month.")).toBeTruthy();

    // So does the Close button.
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Copilot" })).getByRole(
        "button",
        { name: "Close" },
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Copilot" })).toBeNull(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Copilot" }));
    expect(await screen.findByText("Two deals close this month.")).toBeTruthy();
  });
});
