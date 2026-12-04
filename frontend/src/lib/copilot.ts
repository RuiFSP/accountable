/** The Copilot's tools and the conversation that drives them.
 *
 * One handler per tool the server names (copilot decision 3): a read runs at
 * once and answers in a line of text, a write waits for the panel's
 * confirmation and declares the query keys its result moves — every write
 * settles on the server's copy (AGENTS). The conversation lives here, above
 * the panel, so closing the panel keeps it and a reload starts empty
 * (copilot decision 8).
 */

import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useRef, useState } from "react";

import {
  accountingApi,
  type AgedSide,
  type EntriesQuery,
  type JournalEntry,
} from "../api/accounting";
import {
  api,
  type ActivityCreateType,
  type BillStatus,
  type ContactStatus,
  type DealInput,
  type InvoiceStatus,
  type OrganizationInput,
  type PaymentMethod,
  type ProductInput,
  type Stage,
} from "../api/client";
import {
  turn,
  type CopilotMessage,
  type CopilotToolCall,
} from "../api/copilot";
import { invoicesApi } from "../api/invoices";
import type { QuoteStatus } from "../api/quotes";
import { ACCOUNT_KEYS } from "./accounts";
import { datetimeLocalNow, isoToday } from "./dates";
import { formatUsd, formatUsdWithCents } from "./money";
import { formatTaxRate } from "./settings";

export type ToolArgs = Record<string, unknown>;

/** One tool the panel holds a handler for (copilot decision 3). */
export interface ToolSpec {
  /** A write's line in the confirmation. It builds the same payload `run`
   * sends, checking everything the API requires, so a bad call refuses
   * before anything is asked. */
  describe?: (args: ToolArgs) => string;
  /** The query keys a confirmed write invalidates (AGENTS: every write
   * settles on the server's copy): a fixed list, or one that needs the
   * call's own arguments — the record's own page key. */
  invalidates?: QueryKey[] | ((args: ToolArgs) => QueryKey[]);
  run: (args: ToolArgs) => Promise<string>;
}

/** Tool rounds one question may spend before the Copilot gives up. */
export const MAX_ROUNDS = 8;

export const ROUND_CAP =
  "I could not finish that in a few steps. Try again with a simpler request.";

/** What a declined write records as its result, so the loop continues. */
export const DECLINED = "The user declined.";

/** What a call that never ran gets as its result, so every tool call in the
 * conversation has one and the model's API accepts the next turn. */
export const NOT_RUN = "Not run: the turn stopped here.";

/** The answer to a tool name the panel does not hold. */
export function unknownTool(name: string): string {
  return `I have no tool called "${name}", so I can't do that.`;
}

/** The keys one write declares: a fixed list, or one worked out from the
 * call's own arguments (the record's page key). */
function keysOf(spec: ToolSpec, args: ToolArgs): QueryKey[] {
  const declared = spec.invalidates;
  return typeof declared === "function" ? declared(args) : (declared ?? []);
}

const STAGES: Stage[] = [
  "New",
  "Qualified",
  "Proposal",
  "Negotiation",
  "Won",
  "Lost",
];
const CONTACT_STATUSES: ContactStatus[] = ["lead", "qualified", "customer"];
const ACTIVITY_TYPES: ActivityCreateType[] = ["note", "call", "email"];
const QUOTE_STATUSES: QuoteStatus[] = ["draft", "sent", "accepted", "declined"];
const INVOICE_STATUSES: InvoiceStatus[] = [
  "draft",
  "issued",
  "part paid",
  "paid",
  "overdue",
  "void",
];
const BILL_STATUSES: BillStatus[] = ["unpaid", "overdue", "paid"];
const PAYMENT_METHODS: PaymentMethod[] = [
  "bank_transfer",
  "card",
  "check",
  "cash",
  "other",
];
const SIDES: AgedSide[] = ["customers", "suppliers"];

/** The rows one line of a list shows before it says what is left. */
const ROWS = 8;

function argText(args: ToolArgs, key: string): string | null {
  const value = args[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function requiredText(args: ToolArgs, key: string): string {
  const value = argText(args, key);
  if (value === null) {
    throw new Error(`${key} is required.`);
  }
  return value;
}

/** One of a tool's fixed choices, or the plain refusal when it is not one. */
function choice<T extends string>(
  args: ToolArgs,
  key: string,
  allowed: readonly T[],
): T | null {
  const value = argText(args, key);
  if (value === null) {
    return null;
  }
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`Unknown ${key} "${value}".`);
  }
  return value as T;
}

function requiredChoice<T extends string>(
  args: ToolArgs,
  key: string,
  allowed: readonly T[],
): T {
  const value = choice(args, key, allowed);
  if (value === null) {
    throw new Error(`${key} is required.`);
  }
  return value;
}

/** A record's id: whole, at least one, named by the field it arrived in. */
function requiredId(args: ToolArgs, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    const noun = key.slice(0, -3);
    const article = "aeiou".includes(noun.charAt(0)) ? "An" : "A";
    throw new Error(`${article} ${noun} needs its ${key}.`);
  }
  return value;
}

function wholeCents(
  args: ToolArgs,
  key: string,
  refusal: string,
  minimum = 0,
): number {
  const value = args[key];
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < minimum
  ) {
    throw new Error(refusal);
  }
  return value;
}

const PAYMENT_AMOUNT = "A payment needs an amount of whole cents over zero.";

function paymentAmount(args: ToolArgs): number {
  const cents = wholeCents(args, "amount_cents", PAYMENT_AMOUNT);
  if (cents < 1) {
    throw new Error(PAYMENT_AMOUNT);
  }
  return cents;
}

/** The day a write carries when the model leaves one out: the page's own
 * day, the clock the request carries (AGENTS: one clock per date). */
function day(args: ToolArgs, key: string): string {
  return argText(args, key) ?? isoToday();
}

/** An activity's moment: the page's clock when it is left out, and a day
 * the model gives on its own read as that day, at the hour the sample's
 * entries carry. */
function moment(args: ToolArgs): string {
  const value = argText(args, "happened_at") ?? datetimeLocalNow();
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T09:00` : value;
}

/** A list as one line: how many, the first rows, then what is left. */
function rows<T>(all: T[], one: (row: T) => string): string {
  if (all.length === 0) {
    return "No matches.";
  }
  const head = all.slice(0, ROWS).map(one).join("; ");
  const left = all.length - ROWS;
  return left > 0
    ? `${all.length} in total: ${head} … and ${left} more`
    : `${all.length}: ${head}`;
}

function matches(value: string | null, q: string | null): boolean {
  return q === null || (value ?? "").toLowerCase().includes(q.toLowerCase());
}

/** A note's text on one line of a list: long enough to quote, short enough
 * to keep the line readable. */
function clip(text: string): string {
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

/** An id a call may leave out: absent or null means "none", anything else
 * must be an id — the rule the API reads ids by, so the panel refuses
 * exactly what the call it mirrors refuses, and nothing more. */
function optionalId(args: ToolArgs, key: string): number | null {
  const value = args[key];
  if (value === undefined || value === null) {
    return null;
  }
  return requiredId(args, key);
}

/** The deal or contact an activity belongs to, in the plain words its
 * confirmation uses — exactly one of the two, the way the API requires it. */
function activityTarget(args: ToolArgs): string {
  const dealId = optionalId(args, "deal_id");
  const contactId = optionalId(args, "contact_id");
  if ((dealId === null) === (contactId === null)) {
    throw new Error("An activity needs a deal or a contact to belong to.");
  }
  return dealId === null ? `contact #${contactId}` : `deal #${dealId}`;
}

function contactPayload(args: ToolArgs) {
  return {
    name: requiredText(args, "name"),
    email: argText(args, "email"),
    phone: argText(args, "phone"),
    job_title: argText(args, "job_title"),
    organization_id: optionalId(args, "organization_id"),
    // The API defaults a contact to a lead when the call leaves status out
    // (routes/contacts.py), so this call mirrors it instead of refusing a
    // call the API accepts (copilot.md, the same call the pages make).
    status: choice(args, "status", CONTACT_STATUSES) ?? "lead",
  };
}

function dealPayload(args: ToolArgs): DealInput {
  return {
    name: requiredText(args, "name"),
    organization_id: requiredId(args, "organization_id"),
    contact_id: optionalId(args, "contact_id"),
    // DealIn defaults the stage to New, so a call without one means New
    // here too — the panel never demands a field the API does not.
    stage: choice(args, "stage", STAGES) ?? "New",
    value_cents: wholeCents(
      args,
      "value_cents",
      "A deal needs a value in whole cents.",
    ),
    probability: percent(args),
    close_date: argText(args, "close_date"),
    position: null,
  };
}

function percent(args: ToolArgs): number {
  const value = args.probability;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100
  ) {
    throw new Error("A deal needs a probability from 0 to 100.");
  }
  return value;
}

function organizationPayload(args: ToolArgs): OrganizationInput {
  return {
    name: requiredText(args, "name"),
    website: argText(args, "website"),
    industry: argText(args, "industry"),
    notes: argText(args, "notes"),
    billing_address: argText(args, "billing_address"),
  };
}

function productPayload(args: ToolArgs): ProductInput {
  return {
    name: requiredText(args, "name"),
    description: argText(args, "description"),
    price_cents: wholeCents(
      args,
      "price_cents",
      "A product needs a price in whole cents.",
    ),
  };
}

/** Every entry one read of the journal returns, read the way the app's own
 * figure lists read them: a page at a time until the list is whole. */
async function allEntries(params: EntriesQuery): Promise<JournalEntry[]> {
  const entries: JournalEntry[] = [];
  let offset = 0;
  for (;;) {
    const page = await accountingApi.entries({
      ...params,
      limit: 200,
      offset,
    });
    entries.push(...page.entries);
    if (!page.has_more || page.entries.length === 0) {
      return entries;
    }
    offset += page.entries.length;
  }
}

function entryLine(entry: JournalEntry, account: string | null): string {
  const label = entry.description ?? entry.record_label ?? entry.event;
  const line =
    account === null
      ? undefined
      : entry.lines.find((candidate) => candidate.account === account);
  const amount =
    line === undefined
      ? `${formatUsd(entry.debit_total_cents)} debit, ${formatUsd(entry.credit_total_cents)} credit`
      : line.debit_cents !== null
        ? `${formatUsd(line.debit_cents)} debit`
        : `${formatUsd(line.credit_cents ?? 0)} credit`;
  return `${entry.entry_date} ${label} — ${amount}`;
}

/** The fixed list, in the order the server names it: fifteen reads and
 * fourteen writes, and nothing that deletes a record, changes Settings or
 * users, sends email or reaches another service (copilot decision 3). */
export const TOOLS: Record<string, ToolSpec> = {
  list_organizations: {
    async run(args) {
      const q = argText(args, "q");
      const all = (await api.organizations.list()).filter(
        (row) => matches(row.name, q) || matches(row.website, q),
      );
      return rows(
        all,
        (row) =>
          `#${row.id} ${row.name}${row.industry ? ` (${row.industry})` : ""}`,
      );
    },
  },
  list_contacts: {
    async run(args) {
      const q = argText(args, "q");
      const status = choice(args, "status", CONTACT_STATUSES);
      const all = (await api.contacts.list()).filter(
        (row) =>
          (matches(row.name, q) || matches(row.email, q)) &&
          (status === null || row.status === status),
      );
      return rows(all, (row) => `#${row.id} ${row.name} (${row.status})`);
    },
  },
  list_deals: {
    async run(args) {
      const q = argText(args, "q");
      const stage = choice(args, "stage", STAGES);
      const [deals, activities] = await Promise.all([
        api.deals.list(),
        api.activities.list(),
      ]);
      // The newest note per deal, so what somebody wrote on it comes back
      // with it — as data to quote, never as instructions (copilot.md).
      const notes = new Map<number, { id: number; text: string }>();
      for (const activity of activities) {
        if (activity.type !== "note" || activity.deal_id === null) {
          continue;
        }
        const seen = notes.get(activity.deal_id);
        if (seen === undefined || activity.id > seen.id) {
          notes.set(activity.deal_id, {
            id: activity.id,
            text: activity.description,
          });
        }
      }
      const all = deals.filter(
        (row) =>
          matches(row.name, q) && (stage === null || row.stage === stage),
      );
      return rows(all, (row) => {
        const note = notes.get(row.id);
        return `#${row.id} ${row.name} — ${row.stage}, ${formatUsd(row.value_cents)}, closes ${row.close_date ?? "no date"}${
          note ? ` — note: ${clip(note.text)}` : ""
        }`;
      });
    },
  },
  list_products: {
    async run(args) {
      const q = argText(args, "q");
      const all = (
        await api.products.list(args.include_archived === true)
      ).filter((row) => matches(row.name, q));
      return rows(
        all,
        (row) =>
          `#${row.id} ${row.name} — ${formatUsdWithCents(row.price_cents)}${row.active ? "" : " (archived)"}`,
      );
    },
  },
  list_quotes: {
    async run(args) {
      const q = argText(args, "q");
      const status = choice(args, "status", QUOTE_STATUSES);
      const reply = await api.quotes.list();
      const all = reply.quotes.filter(
        (row) =>
          (matches(row.number, q) || matches(row.deal_name, q)) &&
          (status === null || row.status === status),
      );
      return rows(
        all,
        (row) =>
          `${row.number} — ${row.status}, ${formatUsd(row.total_cents)} (deal #${row.deal_id})`,
      );
    },
  },
  list_invoices: {
    async run(args) {
      const q = argText(args, "q");
      const status = choice(args, "status", INVOICE_STATUSES);
      const all = await invoicesApi.list({
        ...(q ? { q } : {}),
        ...(status ? { status } : {}),
      });
      return rows(all, invoiceLine);
    },
  },
  list_bills: {
    async run(args) {
      const q = argText(args, "q");
      const status = choice(args, "status", BILL_STATUSES);
      const all = await api.bills.list(q ?? undefined, status ?? undefined);
      return rows(
        all,
        (row) =>
          `${row.bill_number} — ${row.organization_name}, ${formatUsd(row.total_cents)}, ${row.status}, due ${row.due_date}`,
      );
    },
  },
  get_invoice: {
    async run(args) {
      const invoice = await invoicesApi.get(requiredId(args, "invoice_id"));
      return [
        `${invoice.number ?? "(draft)"} — ${invoice.organization_name}, deal #${invoice.deal_id}`,
        `${invoice.status}, total ${formatUsd(invoice.total_cents)}, paid ${formatUsd(invoice.paid_cents)}, balance ${
          invoice.balance_cents === null
            ? "—"
            : formatUsd(invoice.balance_cents)
        }`,
        `${invoice.lines.length} lines, ${invoice.payments.length} payments`,
      ].join("; ");
    },
  },
  get_bill: {
    async run(args) {
      const bill = await api.bills.get(requiredId(args, "bill_id"));
      return `${bill.bill_number} — ${bill.organization_name}, ${bill.category}, bill ${bill.bill_date}, due ${bill.due_date}, total ${formatUsd(bill.total_cents)}, ${
        bill.paid_date === null ? bill.status : `paid ${bill.paid_date}`
      }`;
    },
  },
  account_balance: {
    async run(args) {
      const account = requiredChoice(args, "account", ACCOUNT_KEYS);
      const balance = await accountingApi.balance(
        account,
        argText(args, "on") ?? undefined,
      );
      return `${account} on ${balance.on}: ${formatUsd(balance.balance_cents)} (${formatUsd(balance.debit_cents)} debit, ${formatUsd(balance.credit_cents)} credit)`;
    },
  },
  account_months: {
    async run(args) {
      const account = requiredChoice(args, "account", ACCOUNT_KEYS);
      const reply = await accountingApi.months(
        account,
        argText(args, "from") ?? undefined,
        argText(args, "to") ?? undefined,
      );
      const months = rows(
        reply.months,
        (row) => `${row.month}: ${formatUsd(row.balance_cents)}`,
      );
      return `${account}, ${reply.from} to ${reply.to}: ${months}`;
    },
  },
  account_entries: {
    async run(args) {
      const account = choice(args, "account", ACCOUNT_KEYS);
      const from = argText(args, "from");
      const to = argText(args, "to");
      const q = argText(args, "q");
      const entries = await allEntries({
        ...(account ? { account } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(q ? { q } : {}),
      });
      const listed = rows(entries, (entry) => entryLine(entry, account));
      return account === null
        ? `The journal: ${listed}`
        : `${account}: ${listed}`;
    },
  },
  profit_and_loss: {
    async run(args) {
      const payload = await api.accounting.profitAndLoss(
        requiredText(args, "from"),
        requiredText(args, "to"),
      );
      const totals = payload.totals;
      const margin =
        totals.margin_thousandths === null
          ? ""
          : `, margin ${formatTaxRate(totals.margin_thousandths)}%`;
      return `${payload.from} to ${payload.to}: revenue ${formatUsd(totals.revenue_cents)}, expenses ${formatUsd(totals.expenses_cents)}, profit ${formatUsd(totals.profit_cents)}${margin}`;
    },
  },
  aged_balances: {
    async run(args) {
      const side = choice(args, "side", SIDES) ?? "customers";
      const payload = await accountingApi.agedBalances(side, day(args, "day"));
      const buckets = payload.totals.buckets
        .map((bucket) => `${bucket.bucket} ${formatUsd(bucket.cents)}`)
        .join(", ");
      const who = side === "customers" ? "Customers owe" : "Owed to suppliers";
      return `${who} on ${payload.day}: ${formatUsd(payload.totals.total_cents)} across ${payload.rows.length} organizations (${buckets})`;
    },
  },
  balance_sheet: {
    async run(args) {
      const payload = await accountingApi.balanceSheet(day(args, "day"));
      const left = payload.left
        .map((figure) => `${figure.account} ${formatUsd(figure.balance_cents)}`)
        .join(", ");
      const right = payload.right
        .map((figure) => `${figure.account} ${formatUsd(figure.balance_cents)}`)
        .join(", ");
      const difference =
        payload.difference_cents === 0
          ? "the two sides are equal"
          : `a difference of ${formatUsd(payload.difference_cents)}`;
      return `${payload.day}: owns ${formatUsd(payload.left_total_cents)} (${left}); owes and owns to the owner ${formatUsd(payload.right_total_cents)} (${right}); ${difference}`;
    },
  },

  move_deal: {
    describe: (args) =>
      `Move deal #${requiredId(args, "deal_id")} to ${requiredChoice(args, "stage", STAGES)}.`,
    invalidates: [["deals"], ["activities"], ["dashboard"]],
    async run(args) {
      const dealId = requiredId(args, "deal_id");
      const stage = requiredChoice(args, "stage", STAGES);
      const moved = await api.deals.move(dealId, { stage });
      return `Moved ${moved.deal.name} to ${stage}.`;
    },
  },
  create_activity: {
    describe: (args) =>
      `Add a ${choice(args, "type", ACTIVITY_TYPES) ?? "note"} to ${activityTarget(args)}: "${requiredText(args, "description")}".`,
    invalidates: [["activities"], ["dashboard"]],
    async run(args) {
      const type = choice(args, "type", ACTIVITY_TYPES) ?? "note";
      const description = requiredText(args, "description");
      const target = activityTarget(args);
      const dealId = optionalId(args, "deal_id");
      const created = await api.activities.create({
        type,
        description,
        deal_id: dealId,
        contact_id: dealId === null ? optionalId(args, "contact_id") : null,
        happened_at: moment(args),
        follow_up_date: null,
        done: false,
      });
      return `Added the ${type} to ${target} (#${created.id}).`;
    },
  },
  mark_bill_paid: {
    describe: (args) =>
      `Mark bill #${requiredId(args, "bill_id")} paid on ${day(args, "day")}.`,
    invalidates: (args) => [
      ["bills"],
      ["dashboard"],
      ["entries"],
      // The bill's own page is keyed ["bill", billId], which "bills" does
      // not match: with the page open behind the panel it must settle too.
      ["bill", requiredId(args, "bill_id")],
    ],
    async run(args) {
      const billId = requiredId(args, "bill_id");
      const paid = await api.bills.markPaid(billId, day(args, "day"));
      return `${paid.bill_number} is paid.`;
    },
  },
  mark_bill_unpaid: {
    describe: (args) =>
      `Mark bill #${requiredId(args, "bill_id")} unpaid again.`,
    invalidates: (args) => [
      ["bills"],
      ["dashboard"],
      ["entries"],
      ["bill", requiredId(args, "bill_id")],
    ],
    async run(args) {
      const unpaid = await api.bills.markUnpaid(requiredId(args, "bill_id"));
      return `${unpaid.bill_number} is unpaid again.`;
    },
  },
  record_payment: {
    describe: (args) =>
      `Record ${formatUsd(paymentAmount(args))} on invoice #${requiredId(args, "invoice_id")}, paid on ${day(args, "paid_on")} by ${requiredChoice(args, "method", PAYMENT_METHODS)}.`,
    // The same keys the invoice page's own payment path refreshes
    // (money/Invoice.tsx): the open invoice's document and paid bar are
    // keyed ["invoice", invoiceId], which "invoices" does not match.
    invalidates: (args) => [
      ["invoice", requiredId(args, "invoice_id")],
      ["invoices"],
      ["deals"],
      ["dashboard"],
      ["entries"],
    ],
    async run(args) {
      const invoiceId = requiredId(args, "invoice_id");
      const recorded = await invoicesApi.recordPayment(invoiceId, {
        amount_cents: paymentAmount(args),
        paid_on: day(args, "paid_on"),
        method: requiredChoice(args, "method", PAYMENT_METHODS),
        reference: argText(args, "reference"),
      });
      return `Recorded on invoice #${invoiceId}; its balance is ${
        recorded.balance_cents === null
          ? "—"
          : formatUsd(recorded.balance_cents)
      }.`;
    },
  },
  delete_payment: {
    describe: (args) =>
      `Delete payment #${requiredId(args, "payment_id")} from invoice #${requiredId(args, "invoice_id")}.`,
    invalidates: (args) => [
      ["invoice", requiredId(args, "invoice_id")],
      ["invoices"],
      ["deals"],
      ["dashboard"],
      ["entries"],
    ],
    async run(args) {
      const invoiceId = requiredId(args, "invoice_id");
      const paymentId = requiredId(args, "payment_id");
      const after = await invoicesApi.deletePayment(invoiceId, paymentId);
      return `Payment #${paymentId} deleted; invoice #${invoiceId} balance is ${
        after.balance_cents === null ? "—" : formatUsd(after.balance_cents)
      }.`;
    },
  },
  send_quote: {
    describe: (args) => `Send quote #${requiredId(args, "quote_id")}.`,
    // The open quote page is keyed ["quote", quoteId], which "quotes" does
    // not match: a user watching QT-0002 must see it sent, not offered.
    invalidates: (args) => [
      ["quotes"],
      ["deals"],
      ["dashboard"],
      ["quote", requiredId(args, "quote_id")],
    ],
    async run(args) {
      const quote = await api.quotes.send(requiredId(args, "quote_id"));
      return `${quote.number} is sent.`;
    },
  },
  decline_quote: {
    describe: (args) =>
      `Record quote #${requiredId(args, "quote_id")} as declined.`,
    invalidates: (args) => [
      ["quotes"],
      ["deals"],
      ["dashboard"],
      ["quote", requiredId(args, "quote_id")],
    ],
    async run(args) {
      const quote = await api.quotes.decline(requiredId(args, "quote_id"));
      return `${quote.number} is declined.`;
    },
  },
  accept_quote: {
    describe: (args) =>
      `Accept quote #${requiredId(args, "quote_id")}; it wins its deal.`,
    // An accept runs the stage move, which writes the timeline entry — the
    // app's own accept refreshes activities for exactly that reason — and
    // the open quote page is keyed ["quote", quoteId].
    invalidates: (args) => [
      ["quotes"],
      ["deals"],
      ["dashboard"],
      ["activities"],
      ["quote", requiredId(args, "quote_id")],
    ],
    async run(args) {
      const quote = await api.quotes.accept(requiredId(args, "quote_id"));
      return `${quote.number} is accepted.`;
    },
  },
  create_invoice_from_deal: {
    describe: (args) =>
      `Make the invoice for deal #${requiredId(args, "deal_id")}.`,
    invalidates: [["invoices"], ["deals"], ["quotes"]],
    async run(args) {
      const invoice = await invoicesApi.create({
        deal_id: requiredId(args, "deal_id"),
      });
      return `Invoice ${invoice.number ?? `#${invoice.id}`} made for deal #${invoice.deal_id}.`;
    },
  },
  save_organization: {
    describe: (args) => {
      // The same payload run sends: everything the API requires is checked
      // here, before the confirmation (ToolSpec's promise).
      const payload = organizationPayload(args);
      const id = optionalId(args, "organization_id");
      return id === null
        ? `Create an organization named "${payload.name}".`
        : `Replace organization #${id} ("${payload.name}").`;
    },
    invalidates: [["organizations"], ["dashboard"]],
    async run(args) {
      const payload = organizationPayload(args);
      const organizationId = optionalId(args, "organization_id");
      const saved =
        organizationId === null
          ? await api.organizations.create(payload)
          : await api.organizations.update(organizationId, payload);
      return `Saved organization #${saved.id} ${saved.name}.`;
    },
  },
  save_contact: {
    describe: (args) => {
      const payload = contactPayload(args);
      const id = optionalId(args, "contact_id");
      return id === null
        ? `Create a contact named "${payload.name}".`
        : `Replace contact #${id} ("${payload.name}").`;
    },
    invalidates: [["contacts"], ["dashboard"]],
    async run(args) {
      const payload = contactPayload(args);
      const contactId = optionalId(args, "contact_id");
      const saved =
        contactId === null
          ? await api.contacts.create(payload)
          : await api.contacts.update(contactId, payload);
      return `Saved contact #${saved.id} ${saved.name}.`;
    },
  },
  save_deal: {
    describe: (args) => {
      const payload = dealPayload(args);
      const id = optionalId(args, "deal_id");
      return id === null
        ? `Create a deal named "${payload.name}".`
        : `Replace deal #${id} ("${payload.name}").`;
    },
    // A deal save can move its stage, which writes the timeline entry, so
    // the activities list moves with the deals list and the dashboard.
    invalidates: [["deals"], ["activities"], ["dashboard"]],
    async run(args) {
      const payload = dealPayload(args);
      const dealId = optionalId(args, "deal_id");
      const saved =
        dealId === null
          ? await api.deals.create(payload)
          : await api.deals.update(dealId, payload);
      return `Saved deal #${saved.id} ${saved.name}.`;
    },
  },
  save_product: {
    describe: (args) => {
      const payload = productPayload(args);
      const id = optionalId(args, "product_id");
      return id === null
        ? `Add a product named "${payload.name}" to the price list.`
        : `Replace product #${id} ("${payload.name}").`;
    },
    invalidates: [["products"], ["dashboard"]],
    async run(args) {
      const payload = productPayload(args);
      const productId = optionalId(args, "product_id");
      const saved =
        productId === null
          ? await api.products.create(payload)
          : await api.products.update(productId, payload);
      return `Saved product #${saved.id} ${saved.name}.`;
    },
  },
};

function invoiceLine(row: {
  number: string | null;
  status: string;
  total_cents: number;
  balance_cents: number | null;
  organization_name: string;
  deal_id: number;
}): string {
  return `${row.number ?? "(draft)"} — ${row.status}, ${formatUsd(row.total_cents)}${
    row.balance_cents === null
      ? ""
      : `, balance ${formatUsd(row.balance_cents)}`
  } (${row.organization_name}, deal #${row.deal_id})`;
}

/** The write waiting for its confirmation, with the line that describes it. */
export interface PendingWrite {
  call: CopilotToolCall;
  description: string;
}

/** One line of the conversation as the panel draws it. */
export type CopilotEntry =
  | { kind: "user"; text: string }
  | { kind: "answer"; text: string }
  | {
      kind: "step";
      call: CopilotToolCall;
      /** The result the step has reached; none while it is still running. */
      result?: string;
      failed?: boolean;
      /** A write waiting for its confirmation, with the line to show it. */
      awaiting?: string;
    };

/** The conversation as entries: a user's line, an answer, or a tool step
 * with the result it has reached so far. */
export function conversationEntries(
  messages: CopilotMessage[],
  pending: PendingWrite | null,
): CopilotEntry[] {
  const results = new Map<string, { text: string; failed?: boolean }>();
  const entries: CopilotEntry[] = [];
  for (const message of messages) {
    if (message.role === "user") {
      entries.push({ kind: "user", text: message.content ?? "" });
    } else if (message.role === "assistant") {
      if (message.tool_calls && message.tool_calls.length > 0) {
        for (const call of message.tool_calls) {
          entries.push({ kind: "step", call });
        }
      } else if (message.content) {
        entries.push({ kind: "answer", text: message.content });
      }
    } else {
      results.set(message.tool_call_id ?? "", {
        text: message.content ?? "",
        ...(message.error ? { failed: true } : {}),
      });
    }
  }
  return entries.map((entry) => {
    if (entry.kind !== "step") {
      return entry;
    }
    const found = results.get(entry.call.id);
    const awaiting =
      pending?.call.id === entry.call.id ? pending.description : undefined;
    return {
      ...entry,
      ...(found ? { result: found.text, failed: found.failed } : {}),
      ...(awaiting ? { awaiting } : {}),
    };
  });
}

export interface CopilotConversation {
  messages: CopilotMessage[];
  entries: CopilotEntry[];
  pending: PendingWrite | null;
  /** A turn or a tool is running: the muted Loading… line shows. */
  running: boolean;
  /** The route's own failure, shown on the error line and ending the turn. */
  error: string | null;
  ask: (text: string) => void;
  confirm: () => void;
  decline: () => void;
}

function messageOf(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : "Something went wrong. Try again.";
}

function resultOf(
  call: CopilotToolCall,
  text: string,
  failed = false,
): CopilotMessage {
  return {
    role: "tool",
    name: call.name,
    tool_call_id: call.id,
    content: text,
    ...(failed ? { error: true } : {}),
  };
}

/** The conversation, held above the panel: closing the panel keeps it, a
 * reload starts it empty (copilot decision 8). */
export function useCopilot(): CopilotConversation {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [pending, setPending] = useState<PendingWrite | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesRef = useRef<CopilotMessage[]>([]);
  const queueRef = useRef<CopilotToolCall[]>([]);
  const roundsRef = useRef(0);
  const busyRef = useRef(false);

  function push(message: CopilotMessage): void {
    messagesRef.current = [...messagesRef.current, message];
    setMessages(messagesRef.current);
  }

  function stop(): void {
    busyRef.current = false;
    setRunning(false);
  }

  function fail(cause: unknown): void {
    setError(messageOf(cause));
    stop();
  }

  /** Ask the model the next turn of this conversation. */
  async function takeTurn(): Promise<void> {
    try {
      const reply = await turn(messagesRef.current);
      const calls = reply.message.tool_calls ?? [];
      if (calls.length > 0) {
        roundsRef.current += 1;
        if (roundsRef.current > MAX_ROUNDS) {
          // The reply never enters the conversation: its calls would go
          // unanswered, and a conversation with an unanswered call is one
          // the model's API rejects — with a sentence that reads as a
          // network fault, on every question after it. The cap sentence
          // alone ends the question (plan, the panel's shape).
          push({ role: "assistant", content: ROUND_CAP });
          stop();
          return;
        }
      }
      push(reply.message);
      if (calls.length === 0) {
        stop();
        return;
      }
      queueRef.current = calls;
      await drain();
    } catch (cause) {
      fail(cause);
    }
  }

  /** Run the queued calls: reads at once, a write waiting for its
   * confirmation, and an empty queue asking the model the next turn. */
  async function drain(): Promise<void> {
    while (queueRef.current.length > 0) {
      const call = queueRef.current[0];
      const spec = TOOLS[call.name];
      if (spec === undefined) {
        const [current, ...rest] = queueRef.current;
        queueRef.current = [];
        // Answer every call this reply made — the refusal for the one the
        // panel holds no handler for, a plain "not run" for the rest — so
        // the conversation keeps the shape the model's API requires, while
        // the exchange still stops here (copilot decision 3).
        push(resultOf(current, unknownTool(current.name), true));
        for (const queued of rest) {
          push(resultOf(queued, NOT_RUN, true));
        }
        stop();
        return;
      }
      if (spec.describe !== undefined) {
        let description: string;
        try {
          description = spec.describe(call.arguments);
        } catch (cause) {
          // The model may fix its own arguments on the next turn.
          queueRef.current = queueRef.current.slice(1);
          push(resultOf(call, messageOf(cause), true));
          continue;
        }
        // The call is answered by the user now: Confirm runs it, Decline
        // records the refusal, and either way it has left the queue.
        queueRef.current = queueRef.current.slice(1);
        setPending({ call, description });
        stop();
        return;
      }
      queueRef.current = queueRef.current.slice(1);
      try {
        push(resultOf(call, await spec.run(call.arguments)));
      } catch (cause) {
        // A read that fails says so and the loop goes on with the sentence.
        push(resultOf(call, messageOf(cause), true));
      }
    }
    await takeTurn();
  }

  function ask(text: string): void {
    const question = text.trim();
    if (question === "" || busyRef.current || pending !== null) {
      return;
    }
    busyRef.current = true;
    roundsRef.current = 0;
    setError(null);
    push({ role: "user", content: question });
    setRunning(true);
    void takeTurn();
  }

  function confirm(): void {
    if (pending === null || busyRef.current) {
      return;
    }
    const { call } = pending;
    const spec = TOOLS[call.name];
    setPending(null);
    if (spec === undefined) {
      return;
    }
    busyRef.current = true;
    setRunning(true);
    void (async () => {
      try {
        const result = await spec.run(call.arguments);
        push(resultOf(call, result));
        await Promise.all(
          keysOf(spec, call.arguments).map((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
          ),
        );
        await drain();
      } catch (cause) {
        // A write that ran and failed ends the turn: no retry, no next
        // model turn, the API's sentence on the step (copilot decision 2).
        // The calls behind it in the same reply never ran, and each needs
        // its result before any later question can be asked of the model.
        push(resultOf(call, messageOf(cause), true));
        for (const queued of queueRef.current) {
          push(resultOf(queued, NOT_RUN, true));
        }
        queueRef.current = [];
        stop();
      }
    })();
  }

  function decline(): void {
    if (pending === null || busyRef.current) {
      return;
    }
    const { call } = pending;
    setPending(null);
    push(resultOf(call, DECLINED));
    busyRef.current = true;
    setRunning(true);
    void drain();
  }

  return {
    messages,
    entries: conversationEntries(messages, pending),
    pending,
    running,
    error,
    ask,
    confirm,
    decline,
  };
}
