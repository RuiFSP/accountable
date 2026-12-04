/** Typed fetch wrapper for the Accountable JSON API. */

import { currentToken, endSession } from "../lib/session";
import type { EntriesPage, JournalEntry } from "./accounting";
import * as quotesApi from "./quotes";

export type Stage =
  "New" | "Qualified" | "Proposal" | "Negotiation" | "Won" | "Lost";

export type ContactStatus = "lead" | "qualified" | "customer";

export type ActivityType = "note" | "call" | "email" | "stage_change";

/** What a person can log through the activity form. */
export type ActivityCreateType = "note" | "call" | "email";

/**
 * Who added a record and who last changed it: an email, or nothing for a
 * record written before this was recorded.
 */
export interface Attribution {
  created_by?: string | null;
  updated_by?: string | null;
}

export interface Organization extends Attribution {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  notes: string | null;
  /** One free-text block, shown on the page and used on the invoices. */
  billing_address: string | null;
}

export interface Contact extends Attribution {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  organization_id: number | null;
  status: ContactStatus;
}

export interface Deal extends Attribution {
  id: number;
  name: string;
  organization_id: number;
  /** The main contact; null once the contact has been deleted. */
  contact_id: number | null;
  stage: Stage;
  value_cents: number;
  probability: number;
  close_date: string | null;
  position: number;
}

export interface Activity extends Attribution {
  id: number;
  type: ActivityType;
  contact_id: number | null;
  deal_id: number | null;
  description: string;
  happened_at: string;
  follow_up_date: string | null;
  done: boolean;
}

/** The team's company settings: one row for everyone. */
export interface CompanySettings {
  id: number;
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  tax_label: string | null;
  /** The rate in thousandths of a percent: 8.875% is 8875. */
  tax_rate_thousandths: number;
  payment_terms_days: number;
  quote_prefix: string | null;
  invoice_prefix: string | null;
  invoice_design: InvoiceDesign;
  accent_color: string;
  /** What the uploaded logo is; its bytes are served at /api/settings/logo. */
  logo_content_type: string | null;
  /** The cash the cash flow chart's line starts from: a pair, both or neither. */
  opening_balance_cents: number | null;
  opening_balance_date: string | null;
  /** The OpenRouter model the Copilot asks, defaulting to openrouter/free. */
  copilot_model: string;
  updated_by: string | null;
  /** An ISO timestamp with an offset. */
  updated_at: string;
}

/** How an invoice is drawn: one of the three designs from Settings. */
export type InvoiceDesign = "classic" | "modern" | "compact";

export interface OrganizationInput {
  name: string;
  website: string | null;
  industry: string | null;
  notes: string | null;
  billing_address: string | null;
}

export interface ContactInput {
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  organization_id: number | null;
  status: ContactStatus;
}

export interface DealInput {
  name: string;
  organization_id: number;
  contact_id: number | null;
  stage: Stage;
  value_cents: number;
  probability: number;
  /** Blank when the deal has no close date yet. */
  close_date: string | null;
  position: number | null;
}

export interface ActivityInput {
  type: ActivityCreateType;
  contact_id: number | null;
  deal_id: number | null;
  description: string;
  happened_at: string;
  follow_up_date: string | null;
  done: boolean;
}

export interface CompanySettingsInput {
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  tax_label: string | null;
  tax_rate_thousandths: number;
  payment_terms_days: number;
  quote_prefix: string | null;
  invoice_prefix: string | null;
  invoice_design: InvoiceDesign;
  accent_color: string;
  opening_balance_cents: number | null;
  opening_balance_date: string | null;
  copilot_model: string;
}

/** An uploaded logo: its bytes travel base64, its type decided from them. */
export interface LogoInput {
  content_type: string;
  data: string;
}

/** A document's state as it is stored; the rest is worked out. */
export type InvoiceStoredStatus = "draft" | "issued" | "void";

/** The one status an invoice shows at a time. */
export type InvoiceStatus =
  "draft" | "issued" | "part paid" | "paid" | "overdue" | "void";

export type PaymentMethod =
  "bank_transfer" | "card" | "check" | "cash" | "other";

export interface InvoiceLine {
  id: number;
  invoice_id: number;
  product_id: number | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  position: number;
}

export interface Payment {
  id: number;
  invoice_id: number;
  paid_on: string;
  amount_cents: number;
  method: PaymentMethod;
  reference: string | null;
  /** Who entered the payment. */
  created_by: string | null;
}

/** An invoice as the lists show it: every sum is the backend's own. */
export interface Invoice extends Attribution {
  id: number;
  number: string | null;
  deal_id: number;
  organization_id: number;
  deal_name: string;
  organization_name: string;
  status: InvoiceStatus;
  issue_date: string | null;
  due_date: string | null;
  subtotal_cents: number;
  tax_label: string | null;
  tax_rate_thousandths: number;
  tax_cents: number;
  total_cents: number;
  paid_cents: number;
  /** None on a draft or a void invoice: those show no balance. */
  balance_cents: number | null;
  bill_to_name: string | null;
  bill_to_address: string | null;
  bill_to_contact_name: string | null;
  bill_to_contact_email: string | null;
}

/** One invoice as its page reads it, with its lines and its payments. */
export interface InvoiceDetail extends Invoice {
  /** The quote this invoice was made from, or null for one made on the deal. */
  quote_id: number | null;
  lines: InvoiceLine[];
  payments: Payment[];
}

export interface InvoiceLineInput {
  product_id: number | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

/**
 * What an invoice is created from: one of the two — the deal, with its form's
 * lines or none for the default line of the whole value, or the quote, whose
 * stored lines do the work and take no lines here.
 */
export interface InvoiceCreateInput {
  deal_id?: number;
  quote_id?: number;
  lines?: InvoiceLineInput[];
}

export interface PaymentInput {
  paid_on: string;
  amount_cents: number;
  method: PaymentMethod;
  reference: string | null;
}

/** What deleting a draft reports: the lines that go with it. */
export interface InvoiceDeleteResult {
  lines: string[];
  counts: Record<string, number>;
}

export interface Product extends Attribution {
  id: number;
  name: string;
  description: string | null;
  price_cents: number;
  active: boolean;
}

export interface ProductInput {
  name: string;
  description: string | null;
  price_cents: number;
}

/** What a bill bought, from the fixed list. */
export type BillCategory =
  "Software" | "Contractors" | "Travel" | "Office" | "Marketing" | "Other";

/**
 * A bill's status, derived from its dates and never stored: paid when the
 * paid date is set, overdue when unpaid and the due date is before today.
 */
export type BillStatus = "unpaid" | "overdue" | "paid";

export interface Bill extends Attribution {
  id: number;
  organization_id: number;
  /** The supplier's name, carried in from the join. */
  organization_name: string;
  bill_number: string;
  bill_date: string;
  due_date: string;
  category: BillCategory;
  amount_cents: number;
  tax_cents: number;
  /** The backend's sum: amount plus tax. */
  total_cents: number;
  notes: string | null;
  paid_date: string | null;
  status: BillStatus;
}

/** No total and no paid date: the backend owns both. */
export interface BillInput {
  organization_id: number;
  bill_number: string;
  bill_date: string;
  due_date: string | null;
  category: BillCategory;
  amount_cents: number;
  tax_cents: number;
  notes: string | null;
}

/** What a delete endpoint reports: the records removed alongside the target. */
export interface CascadeResult {
  contacts?: string[];
  deals?: string[];
  activities?: string[];
  /** How many of each kind went, straight from the server. */
  counts?: Record<string, number>;
}

/** What a search can match: the four kinds of record, as the API names them. */
export type SearchKind = "organization" | "contact" | "deal" | "product";

/** One match from the top-bar search: its kind, id and name. */
export interface SearchResult {
  kind: SearchKind;
  id: number;
  name: string;
}

export interface WonMonth {
  month: string;
  revenue_cents: number;
  deals: number;
}

export interface FunnelStageRow {
  stage: Stage;
  count: number;
  value_cents: number;
  expected_cents: number;
}

export interface ColumnTotals {
  count: number;
  value_cents: number;
  expected_cents: number;
}

/** How much of the debt is in each aging bucket, oldest money last. */
export interface AgingRow {
  bucket: string;
  cents: number;
}

/** What arrived in each of the last 12 months, as the charts plot it. */
export interface PaymentPoint {
  label: string;
  cents: number;
}

export interface MoneySummary {
  owed_cents: number;
  overdue_cents: number;
  aging: AgingRow[];
  payments: { month: string; cents: number }[];
}

/** The total and count of a window of bills, tax included. */
export interface BillTotal {
  total_cents: number;
  count: number;
}

/** One row of the due-date timeline: the supplier, its due date and total. */
export interface DueBillRow {
  supplier: string;
  due_date: string;
  total_cents: number;
}

/** One month of spending: a cents figure per category. */
export interface SpendingMonth {
  month: string;
  categories: Record<BillCategory, number>;
}

/** What the books hold for a month, or for a range as a whole. */
export interface ProfitAndLossFigures {
  revenue_cents: number;
  /** The six expense categories, in cents, keyed the way a bill stores them. */
  expenses: Record<BillCategory, number>;
  expenses_cents: number;
  profit_cents: number;
  /** Thousandths of a percent — 47,080 is 47.08% — null without revenue. */
  margin_thousandths: number | null;
}

/** One month of the profit and loss statement. */
export interface ProfitAndLossMonth extends ProfitAndLossFigures {
  month: string;
}

/** The profit and loss figures for a range: one row per month, and the
 * range's own totals carrying the margin. */
export interface ProfitAndLossPayload {
  from: string;
  to: string;
  months: ProfitAndLossMonth[];
  totals: ProfitAndLossFigures;
}

/** One row of a figure's list: the entry it came from with the debit and
 * the credit of the line that moves the figure. */
export interface BookEntry {
  entry_id: number;
  entry_date: string;
  event: string;
  /** "invoice", "payment", "bill" or "settings", so a row can link out. */
  record_kind: string;
  record_id: number;
  /** The entry this one cancels, on a reversing entry. */
  reverses_entry_id: number | null;
  debit_cents: number | null;
  credit_cents: number | null;
  created_by: string | null;
  /** Where the record's page lives and how the reply names it, read from
   * the record when the request comes in: a payment to the invoice it paid,
   * the opening balance to Settings. Null once the record is gone. */
  record_path?: string | null;
  record_label?: string | null;
}

/** One line with the account it sits on, so a list merged across accounts
 * still knows which figure each line moves. */
export interface AccountEntry extends BookEntry {
  account: string;
}

/** The payables half of the dashboard's Money section. */
export interface Payables {
  /** Every bill not yet paid: "Bills to pay". */
  unpaid: BillTotal;
  overdue: BillTotal;
  /** The bills due from today through 30 days from today, soonest first. */
  due_soon: BillTotal & { rows: DueBillRow[] };
  /** Each paid bill's total in the month it was paid, over 12 buckets. */
  spending: SpendingMonth[];
}

/** One month of the cash flow chart: money in, money out, the balance line. */
export interface CashFlowMonth {
  month: string;
  money_in_cents: number;
  money_out_cents: number;
  /** The balance at this month's end; null before the opening balance's month. */
  balance_cents: number | null;
}

/** One invoice behind a forecast month: what lands, and when it is expected. */
export interface CashFlowInvoice {
  number: string;
  expected_date: string;
  balance_cents: number;
}

/** One unpaid bill behind a forecast month, with the day it is expected. */
export interface CashFlowBill {
  supplier: string;
  due_date: string;
  expected_date: string;
  total_cents: number;
}

/** One of the three forecast month ends, with everything that lands in it. */
export interface CashFlowForecastMonth {
  end_date: string;
  /** Today's balance plus everything expected up to this end. */
  balance_cents: number;
  invoices: CashFlowInvoice[];
  bills: CashFlowBill[];
}

/** An open deal behind the likely-deals band: value × probability, expected. */
export interface LikelyDeal {
  name: string;
  expected_date: string;
  expected_cents: number;
}

/** The cash flow chart's figures, worked out when the dashboard loads. */
export interface CashFlow {
  months: CashFlowMonth[];
  /** Today's balance: where the dashed forecast starts; null with no pair. */
  today_cents: number | null;
  /** The three month ends from today, with the lists behind each. */
  forecast: CashFlowForecastMonth[];
  /** The band's own data: never part of the forecast line. */
  deals: LikelyDeal[];
}

export interface DashboardPayload {
  won: { months: WonMonth[]; total_revenue_cents: number; total_deals: number };
  pipeline: { value_cents: number; expected_cents: number; count: number };
  funnel: {
    stages: FunnelStageRow[];
    won_12m_cents: number;
    won_12m_count: number;
    lost_cents: number;
    lost_count: number;
  };
  money: MoneySummary;
  recent_activity: Activity[];
  follow_ups: {
    overdue: Activity[];
    upcoming: Activity[];
    overdue_count: number;
    open_count: number;
  };
  payables: Payables;
  cash_flow: CashFlow;
}

export interface StageMoveInput {
  stage: Stage;
  /** Omitted for the end of the target column: the move a Copilot write
   * makes when it names only a stage (copilot.md). */
  position?: number;
}

export interface StageMoveResult {
  deal: Deal;
  totals: {
    board: { value_cents: number; expected_cents: number; count: number };
    columns: Record<Stage, ColumnTotals>;
  };
}

/** A refusal's detail, whether the backend sent one string or a field's list. */
function detailMessage(detail: unknown): string {
  if (typeof detail === "string") {
    return detail;
  }
  if (!Array.isArray(detail)) {
    return "";
  }
  return detail
    .map((item) => {
      if (typeof item !== "object" || item === null) {
        return "";
      }
      const { loc, msg } = item as { loc?: unknown; msg?: unknown };
      const where = Array.isArray(loc)
        ? loc.filter((part) => part !== "body").join(".")
        : "";
      return typeof msg === "string" ? (where ? `${where}: ${msg}` : msg) : "";
    })
    .filter(Boolean)
    .join("; ");
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = currentToken();
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      // Only ever with a token: a signed-out request is today's request.
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (response.status === 401) {
    // The backend refused who we thought we were; the screen comes back.
    endSession();
  }
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail = detailMessage(body.detail);
    } catch {
      // The response had no JSON body; fall back to the status.
    }
    throw new Error(
      detail || `Request to ${path} failed with status ${response.status}`,
    );
  }
  return (await response.json()) as T;
}

export function post<T>(path: string, payload?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
}

export function put<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, { method: "PUT", body: JSON.stringify(payload) });
}

export function del<T>(path: string): Promise<T> {
  return request<T>(path, { method: "DELETE" });
}

/** The bytes behind a path, such as an invoice's PDF, signed in like any call. */
export async function blobRequest(path: string): Promise<Blob> {
  const token = currentToken();
  const response = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (response.status === 401) {
    endSession();
  }
  if (!response.ok) {
    throw new Error(`Request to ${path} failed with status ${response.status}`);
  }
  return response.blob();
}

/** The uploaded logo as an image source, or null when none is uploaded. */
export async function logoDataUrl(): Promise<string | null> {
  try {
    return await dataUrl(await blobRequest("/api/settings/logo"));
  } catch {
    return null;
  }
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read the logo."));
    reader.readAsDataURL(blob);
  });
}

/** The accounting routes with their range on the query string, or the plain
 * route when no range is asked for and the server picks its own default. */
function withRange(path: string, from?: string, to?: string): string {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const query = params.toString();
  if (!query) {
    return path;
  }
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}

/** The entries route's own page size ceiling: a figure's list is read in as
 * few requests as one page can hold, and then the pages after it. */
const FIGURE_LIMIT = 200;

/** One page of one account's entries in a range, as the route answers it.
 * An empty `from` means no lower bound at all: the list starts at the books'
 * first entry and the parameter is left off the query (accounting
 * decision 27). */
function entriesPath(
  account: string,
  from: string,
  to: string,
  offset = 0,
): string {
  const params = new URLSearchParams();
  params.set("account", account);
  if (from) {
    params.set("from", from);
  }
  params.set("to", to);
  params.set("limit", String(FIGURE_LIMIT));
  if (offset > 0) {
    params.set("offset", String(offset));
  }
  return `/api/accounting/entries?${params.toString()}`;
}

/** One entry reduced to the line it puts on this account: the entries route
 * answers with whole entries, and a figure's list shows the lines that move
 * it. */
function accountRow(account: string, entry: JournalEntry): AccountEntry | null {
  const line = entry.lines.find((candidate) => candidate.account === account);
  if (line === undefined) {
    return null;
  }
  return {
    ...entry,
    account,
    debit_cents: line.debit_cents,
    credit_cents: line.credit_cents,
  };
}

/** Every entry one account holds in the range: the route pages them, so a
 * period longer than one page is still all of it. With no lower bound the
 * list runs from the books' first entry. */
async function accountEntries(
  account: string,
  from: string,
  to: string,
): Promise<AccountEntry[]> {
  const rows: AccountEntry[] = [];
  let offset = 0;
  let page: EntriesPage;
  do {
    page = await request<EntriesPage>(entriesPath(account, from, to, offset));
    for (const entry of page.entries) {
      const row = accountRow(account, entry);
      if (row !== null) {
        rows.push(row);
      }
    }
    offset += page.entries.length;
  } while (page.has_more && page.entries.length > 0);
  return rows;
}

/** The entries behind a figure that spans several accounts: the one route
 * asked once per account, in parallel, then merged and ordered by date and
 * entry — and they fail together, so a list is never a part-list. An empty
 * `from` has the list start at the books' first entry, so a figure is read
 * from there to the day and no further (accounting decision 27). */
async function entriesFor(
  accounts: string[],
  from: string,
  to: string,
): Promise<AccountEntry[]> {
  const lists = await Promise.all(
    accounts.map((account) => accountEntries(account, from, to)),
  );
  return lists
    .flat()
    .sort(
      (a, b) =>
        a.entry_date.localeCompare(b.entry_date) || a.entry_id - b.entry_id,
    );
}

export const api = {
  organizations: {
    list: () => request<Organization[]>("/api/organizations"),
    create: (payload: OrganizationInput) =>
      post<Organization>("/api/organizations", payload),
    update: (id: number, payload: OrganizationInput) =>
      put<Organization>(`/api/organizations/${id}`, payload),
    remove: (id: number) => del<CascadeResult>(`/api/organizations/${id}`),
  },
  contacts: {
    list: () => request<Contact[]>("/api/contacts"),
    create: (payload: ContactInput) => post<Contact>("/api/contacts", payload),
    update: (id: number, payload: ContactInput) =>
      put<Contact>(`/api/contacts/${id}`, payload),
    remove: (id: number) => del<CascadeResult>(`/api/contacts/${id}`),
  },
  deals: {
    list: () => request<Deal[]>("/api/deals"),
    create: (payload: DealInput) => post<Deal>("/api/deals", payload),
    update: (id: number, payload: DealInput) =>
      put<Deal>(`/api/deals/${id}`, payload),
    move: (id: number, payload: StageMoveInput) =>
      post<StageMoveResult>(`/api/deals/${id}/stage`, payload),
    remove: (id: number) => del<CascadeResult>(`/api/deals/${id}`),
  },
  dashboard: {
    get: () => request<DashboardPayload>("/api/dashboard"),
  },
  accounting: {
    profitAndLoss: (from?: string, to?: string) =>
      request<ProfitAndLossPayload>(
        withRange("/api/accounting/profit-and-loss", from, to),
      ),
    entries: (account: string, from: string, to: string) =>
      accountEntries(account, from, to),
    entriesFor,
  },
  settings: {
    get: () => request<CompanySettings>("/api/settings"),
    save: (payload: CompanySettingsInput) =>
      put<CompanySettings>("/api/settings", payload),
    saveLogo: (payload: LogoInput) =>
      put<CompanySettings>("/api/settings/logo", payload),
    removeLogo: () => del<CompanySettings>("/api/settings/logo"),
  },
  search: {
    find: (q: string) =>
      request<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`),
  },
  activities: {
    list: () => request<Activity[]>("/api/activities"),
    create: (payload: ActivityInput) =>
      post<Activity>("/api/activities", payload),
    update: (id: number, payload: ActivityInput) =>
      put<Activity>(`/api/activities/${id}`, payload),
    remove: (id: number) => del<CascadeResult>(`/api/activities/${id}`),
  },
  products: {
    list: (includeArchived = false) =>
      request<Product[]>(
        includeArchived
          ? "/api/products?include_archived=true"
          : "/api/products",
      ),
    create: (payload: ProductInput) => post<Product>("/api/products", payload),
    update: (id: number, payload: ProductInput) =>
      put<Product>(`/api/products/${id}`, payload),
    archive: (id: number) => post<Product>(`/api/products/${id}/archive`),
    restore: (id: number) => post<Product>(`/api/products/${id}/restore`),
  },
  // The quotes area's calls, from api/quotes.ts: the shared `api` object
  // carries every area, so one mock stands in for all of them in tests.
  quotes: quotesApi,
  bills: {
    list: (q?: string, status?: BillStatus, organizationId?: number) => {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      if (organizationId !== undefined) {
        params.set("organization_id", String(organizationId));
      }
      const query = params.toString();
      return request<Bill[]>(query ? `/api/bills?${query}` : "/api/bills");
    },
    get: (id: number) => request<Bill>(`/api/bills/${id}`),
    create: (payload: BillInput) => post<Bill>("/api/bills", payload),
    update: (id: number, payload: BillInput) =>
      put<Bill>(`/api/bills/${id}`, payload),
    remove: (id: number) => del<CascadeResult>(`/api/bills/${id}`),
    markPaid: (id: number, day?: string) =>
      post<Bill>(`/api/bills/${id}/paid`, day ? { day } : undefined),
    markUnpaid: (id: number) => post<Bill>(`/api/bills/${id}/unpaid`),
  },
};
