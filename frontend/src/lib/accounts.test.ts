import { describe, expect, it } from "vitest";

import {
  ACCOUNT_KEYS,
  ACCOUNT_NAMES,
  accountName,
  ledgerPath,
} from "./accounts";

describe("accounts", () => {
  it("holds all twelve accounts, by key and by name", () => {
    expect(ACCOUNT_KEYS).toEqual([
      "cash",
      "receivable",
      "payable",
      "tax_payable",
      "owners_equity",
      "revenue",
      "expense_software",
      "expense_contractors",
      "expense_travel",
      "expense_office",
      "expense_marketing",
      "expense_other",
    ]);
    expect(Object.keys(ACCOUNT_NAMES)).toEqual(ACCOUNT_KEYS);
    expect(Object.values(ACCOUNT_NAMES)).toEqual([
      "Cash",
      "Receivable",
      "Payable",
      "Tax payable",
      "Owner's equity",
      "Revenue",
      "Software",
      "Contractors",
      "Travel",
      "Office",
      "Marketing",
      "Other",
    ]);
  });

  it("never leaves a key as its own label", () => {
    for (const [key, name] of Object.entries(ACCOUNT_NAMES)) {
      expect(name).not.toBe(key);
      expect(accountName(key)).toBe(name);
    }
    // A key the chart doesn't hold has no name to show: the page shows the
    // server's sentence rather than the key.
    expect(accountName("expense_nothing")).toBeUndefined();
  });

  it("sends every account to its own ledger", () => {
    expect(ledgerPath("cash")).toBe("/accounting/ledger/cash");
    expect(ledgerPath("expense_contractors")).toBe(
      "/accounting/ledger/expense_contractors",
    );
  });
});
