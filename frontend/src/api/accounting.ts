/**
 * The books' reads: the entries behind the Journal, the ledgers and the
 * panels, the month figures behind a ledger's chart, and the figures the
 * Aged balances and Balance sheet pages show for a day. Everything is read;
 * nothing here posts, changes or deletes an entry.
 */

import { request, type AgingRow } from "./client";

/** The four records an entry can come from, as the API names them. */
export type RecordKind = "invoice" | "payment" | "bill" | "settings";

/** One line of an entry: a debit or a credit, never both, and, on the
 * account a ledger reads, the balance running at that line. */
export interface EntryLine {
  account: string;
  debit_cents: number | null;
  credit_cents: number | null;
  running_balance_cents: number | null;
}

/** One whole entry with every line it holds, as the read answers. */
export interface JournalEntry {
  entry_id: number;
  entry_date: string;
  event: string;
  record_kind: RecordKind;
  record_id: number;
  reverses_entry_id: number | null;
  /** The entry that cancels this one, when something has. */
  reversed_by: number | null;
  created_by: string | null;
  debit_total_cents: number;
  credit_total_cents: number;
  /** Read from the record when the request comes in: never stored. */
  description: string | null;
  document_number: string | null;
  record_label: string | null;
  record_path: string | null;
  lines: EntryLine[];
}

/** One page of entries, and whether another page follows it. */
export interface EntriesPage {
  entries: JournalEntry[];
  has_more: boolean;
}

/** Every filter is optional: with none, this is every entry, newest first. */
export interface EntriesQuery {
  account?: string;
  record_kind?: RecordKind;
  record_id?: number;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  offset?: number;
  order?: "new" | "old";
}

/** One account's balance at the end of the day read, in its own direction. */
export interface AccountBalance {
  account: string;
  on: string;
  debit_cents: number;
  credit_cents: number;
  balance_cents: number;
}

/** One calendar month's own totals and the balance at its month's end. */
export interface MonthRow {
  month: string;
  debit_cents: number;
  credit_cents: number;
  balance_cents: number;
}

export interface MonthsReply {
  account: string;
  from: string;
  to: string;
  months: MonthRow[];
}

/** Which side of the Aged balances a reader is on. */
export type AgedSide = "customers" | "suppliers";

/** One open invoice or bill behind a row of the Aged balances. */
export interface AgedDocument {
  kind: "invoice" | "bill";
  id: number;
  number: string;
  due_date: string | null;
  /** Days past the due date, or null while it is not yet due. */
  days_past_due: number | null;
  balance_cents: number;
  /** Where the record's own page lives. */
  path: string;
}

/** One organization: its id — two organizations may share a name, so the row
 * is keyed by this rather than by the name — its five buckets in the reply's
 * order, its total, and the open records behind it oldest first. */
export interface AgedRow {
  organization_id: number;
  organization: string;
  buckets: AgingRow[];
  total_cents: number;
  documents: AgedDocument[];
}

/** The five bucket totals across the list, and the grand total at its foot. */
export interface AgedTotals {
  buckets: AgingRow[];
  total_cents: number;
}

/** What the one aged-balances read answers with. */
export interface AgedBalancesPayload {
  side: AgedSide;
  day: string;
  rows: AgedRow[];
  totals: AgedTotals;
}

/** The six figures the balance sheet shows: the five accounts it carries
 * and profit — the one entry that is not an account (accounting decision 26). */
export type BalanceFigure =
  | "cash"
  | "receivable"
  | "payable"
  | "tax_payable"
  | "owners_equity"
  | "profit";

/** One figure of the balance sheet: an account's key — or "profit" — and what
 * it holds in its own direction at the end of the day read. */
export interface BalanceSheetFigure {
  account: BalanceFigure;
  balance_cents: number;
}

/** What the one balance-sheet read answers with: the two sides in their
 * order, both totals and the difference the page names when it is not zero. */
export interface BalanceSheetPayload {
  /** The day the figures were read for: the day actually read. */
  day: string;
  left: BalanceSheetFigure[];
  right: BalanceSheetFigure[];
  left_total_cents: number;
  right_total_cents: number;
  difference_cents: number;
}

/** How many entries a page holds, on both sides of the wire. */
export const PAGE_SIZE = 50;

function query(params: object): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

/** The accounting area's requests, in the seam client.ts leaves for each area. */
export const accountingApi = {
  /** One account's balance at the end of a day, defaulting to today. */
  balance: (account: string, day?: string) =>
    request<AccountBalance>(
      `/api/accounting/balance${query({ account, on: day })}`,
    ),
  entries: (params: EntriesQuery = {}) =>
    request<EntriesPage>(`/api/accounting/entries${query(params)}`),
  months: (account: string, from?: string, to?: string) =>
    request<MonthsReply>(
      `/api/accounting/months${query({ account, from, to })}`,
    ),
  /** The aged balances for one side of the books on one chosen day. */
  agedBalances: (side: AgedSide, day: string) =>
    request<AgedBalancesPayload>(
      `/api/accounting/aged-balances${query({ side, day })}`,
    ),
  /** What the business owns against what it owes on one chosen day. */
  balanceSheet: (day: string) =>
    request<BalanceSheetPayload>(
      `/api/accounting/balance-sheet${query({ day })}`,
    ),
};
