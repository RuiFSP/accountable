/**
 * The twelve fixed accounts, by key and by name: one map, so the Journal's
 * filter, the Journal's account column, a ledger's heading and every account
 * link say the same thing and never show a key like "expense_software".
 */

export const ACCOUNT_NAMES = {
  cash: "Cash",
  receivable: "Receivable",
  payable: "Payable",
  tax_payable: "Tax payable",
  owners_equity: "Owner's equity",
  revenue: "Revenue",
  expense_software: "Software",
  expense_contractors: "Contractors",
  expense_travel: "Travel",
  expense_office: "Office",
  expense_marketing: "Marketing",
  expense_other: "Other",
} as const;

export type AccountKey = keyof typeof ACCOUNT_NAMES;

/** The twelve keys, in the order the chart of accounts lists them. */
export const ACCOUNT_KEYS = Object.keys(ACCOUNT_NAMES) as AccountKey[];

/** The name an account shows by, or nothing for a key the chart doesn't
 * hold — a page shows the server's sentence rather than the key. */
export function accountName(key: string): string | undefined {
  return (ACCOUNT_NAMES as Record<string, string>)[key];
}

/** Where an account's own ledger lives, from any link that names one. */
export function ledgerPath(key: string): string {
  return `/accounting/ledger/${key}`;
}
