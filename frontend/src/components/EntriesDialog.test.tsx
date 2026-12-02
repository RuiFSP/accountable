/** The drill-down both report pages open: the rows it is given, the total
 * under them, and the three lines it shows while nothing has arrived (the
 * Profit and loss page's own tests are the guard that this moved intact). */

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import EntriesDialog, { type EntryRow } from "./EntriesDialog";

afterEach(cleanup);

/** Three rows of the shape a page maps its entries to: one with no page to
 * open, so its label stands alone. */
function rows(): EntryRow[] {
  return [
    {
      key: "1-cash",
      date: "2026-01-05",
      description: "Opening balance",
      account: "Cash",
      link: { to: "/settings", label: "Settings" },
      cents: -50_123,
    },
    {
      key: "2-cash",
      date: "2026-01-10",
      description: "Payment recorded",
      account: "Cash",
      link: { to: "/money/invoices/7", label: "Invoice" },
      cents: 40_000,
    },
    {
      key: "3-receivable",
      date: "2026-02-11",
      description: "Payment deleted",
      account: "Receivable",
      link: { label: "payment" },
      cents: 0,
    },
  ];
}

interface Props {
  onClose: () => void;
  rows?: EntryRow[];
  total?: number;
  empty?: string;
  loading?: boolean;
  error?: boolean;
}

function Harness({
  onClose,
  rows: given = rows(),
  total = -10_123,
  empty,
  loading = false,
  error = false,
}: Props) {
  return (
    <MemoryRouter>
      <EntriesDialog
        title="Cash · Jan 5, 2026"
        totalLabel="Total Cash"
        rows={given}
        total={total}
        empty={empty}
        loading={loading}
        error={error}
        onClose={onClose}
      />
    </MemoryRouter>
  );
}

function renderDialog(props: Props) {
  return render(<Harness {...props} />);
}

describe("EntriesDialog", () => {
  it("lists the rows it is given, dated, described, named and linked", () => {
    renderDialog({ onClose: () => {} });

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-label")).toBe("Cash · Jan 5, 2026");
    const items = within(dialog).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    const first = items[0];
    expect(first.textContent).toContain("Jan 5, 2026");
    expect(first.textContent).toContain("Opening balance");
    // The account, because this list spans the books' accounts.
    expect(first.textContent).toContain("Cash");
    expect(
      within(first)
        .getByRole("link", { name: "Settings" })
        .getAttribute("href"),
    ).toBe("/settings");
    expect(within(first).getByText("-$501.23").className).toContain("num");

    const second = items[1];
    expect(
      within(second)
        .getByRole("link", { name: "Invoice" })
        .getAttribute("href"),
    ).toBe("/money/invoices/7");
    expect(within(second).getByText("$400")).toBeTruthy();

    // A row with no page of its own keeps its label standing alone.
    expect(within(items[2]).queryByRole("link")).toBeNull();
    expect(items[2].textContent).toContain("payment");
  });

  it("totals the figure at the foot", () => {
    renderDialog({ onClose: () => {}, total: -10_123 });

    const foot = screen.getByText(/Total Cash/);
    expect(foot.className).toContain("pl-entries-total");
    expect(within(foot).getByText("-$101.23")).toBeTruthy();
  });

  it("says so while nothing has arrived", () => {
    renderDialog({ onClose: () => {}, loading: true });

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByText(/Total Cash/)).toBeNull();
  });

  it("keeps the dialog open and says why when the read fails", () => {
    renderDialog({ onClose: () => {}, error: true });

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Could not load the entries.",
    );
    expect(within(dialog).queryByRole("listitem")).toBeNull();
  });

  it("shows the plain empty line when the answer holds nothing", () => {
    renderDialog({ onClose: () => {}, rows: [] });

    expect(screen.getByText("No entries in this period.")).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByText(/Total Cash/)).toBeNull();
  });

  it("says the sentence it is given when the list is empty", () => {
    // A dialog titled by one day passes its own point-in-time wording; the
    // Profit and loss page passes nothing and keeps the period wording.
    renderDialog({
      onClose: () => {},
      rows: [],
      empty: "No entries on this day.",
    });

    expect(screen.getByText("No entries on this day.")).toBeTruthy();
    expect(screen.queryByText("No entries in this period.")).toBeNull();
  });

  it("closes it", () => {
    function Closing() {
      const [open, setOpen] = useState(true);
      return open ? <Harness onClose={() => setOpen(false)} /> : null;
    }
    render(<Closing />);

    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
