/**
 * The books' reads: the entries behind the Journal, the ledgers and the
 * panels, and the month figures behind a ledger's chart. Everything is read;
 * nothing here posts, changes or deletes an entry.
 */

import { request } from "./client";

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

/** How many entries a page holds, on both sides of the wire. */
export const PAGE_SIZE = 50;

function query(params: EntriesQuery): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

/** The accounting area's requests, in the seam client.ts leaves for each area. */
export const accountingApi = {
  entries: (params: EntriesQuery = {}) =>
    request<EntriesPage>(`/api/accounting/entries${query(params)}`),
  months: (account: string, from?: string, to?: string) =>
    request<MonthsReply>(
      `/api/accounting/months${query({ account, from, to })}`,
    ),
};
