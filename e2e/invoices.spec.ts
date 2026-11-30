import { expect, type APIRequestContext } from "@playwright/test";

import {
  createWonDeal,
  isoDaysFromNow,
  issueInvoice,
  resetSampleData,
  signIn,
  test,
  watchConsole,
} from "./helpers";

test.beforeAll(() => {
  resetSampleData();
});

/** A rate in thousandths of a percent, as the app shows it: 8875 is 8.875. */
function percent(thousandths: number): string {
  const whole = Math.trunc(thousandths / 1000);
  const fraction = thousandths % 1000;
  if (fraction === 0) {
    return String(whole);
  }
  return `${whole}.${String(fraction).padStart(3, "0").replace(/0+$/, "")}`;
}

/** Change one setting and put every other one back as it was. */
async function setTaxRate(
  request: APIRequestContext,
  rate: number,
): Promise<void> {
  const current = (await (await request.get("/api/settings")).json()) as Record<
    string,
    unknown
  >;
  const saved = await request.put("/api/settings", {
    data: { ...current, tax_rate_thousandths: rate },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
}

/** The invoice's title: its number, or "Draft invoice". */
async function pageHeading(page: import("@playwright/test").Page) {
  return (await page.locator(".page-title h2").innerText()).trim();
}

function dateOn(daysFromNow: number): string {
  const day = new Date();
  day.setDate(day.getDate() + daysFromNow);
  return day.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

test("a won deal takes a three-line invoice that adds up, edits and issues", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);
  const deal = await createWonDeal(request, "E2E three-line invoice", 39_750);

  await page.goto(`/deals/${deal.id}`);
  await page.getByRole("button", { name: "Create invoice" }).click();
  const dialog = page.getByRole("dialog", { name: "Create invoice" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".invoice-allocation")).toContainText(
    "Deal value $397.50",
  );
  await expect(dialog.locator(".invoice-allocation")).toContainText(
    "Still to allocate $0.00",
  );

  // The one default line becomes three lines from the product list.
  await dialog
    .getByRole("button", { name: "Remove E2E three-line invoice" })
    .click();
  for (const product of [
    "Starter license",
    "Team license",
    "Priority support",
  ]) {
    const select = dialog.getByLabel("Add a line from a product");
    const value = await select
      .locator("option", { hasText: product })
      .first()
      .getAttribute("value");
    await select.selectOption(value!);
  }

  await expect(dialog.locator(".invoice-allocation")).toContainText(
    "Subtotal $397.50",
  );
  await expect(dialog.locator(".invoice-allocation")).toContainText(
    "Still to allocate $0.00",
  );
  await expect(
    dialog.getByRole("button", { name: "Save", exact: true }),
  ).toBeEnabled();

  // The preview beside the form draws the same document.
  const sheet = dialog.locator(".invoice-sheet");
  for (const product of [
    "Starter license",
    "Team license",
    "Priority support",
  ]) {
    await expect(sheet.locator(".sheet-lines")).toContainText(product);
  }
  await expect(sheet.locator(".sheet-bill-name")).toHaveText(
    "Northwind Traders",
  );
  await expect(sheet.locator(".sheet-totals")).toContainText("$397.50");
  await expect(sheet.locator(".sheet-totals")).toContainText("$35.28");
  await expect(sheet.locator(".sheet-totals")).toContainText("$432.78");

  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".invoice-panel")).toContainText("Draft");

  // The draft opens, changes and saves what was typed.
  await page.getByRole("link", { name: "Draft" }).click();
  await expect(
    page.getByRole("heading", { name: "Draft invoice" }),
  ).toBeVisible();
  await expect(page.locator(".invoice-sheet")).toContainText("Starter license");

  await page.getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "Edit invoice" });
  await editor
    .getByLabel("Description")
    .first()
    .fill("Starter license, extended");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.locator(".invoice-sheet")).toContainText(
    "Starter license, extended",
  );

  // Issuing from the same dialog gives it its number and the due date.
  await page.getByRole("button", { name: "Edit" }).click();
  await page
    .getByRole("dialog", { name: "Edit invoice" })
    .getByRole("button", { name: "Save and issue" })
    .click();
  await expect(page.locator(".page-title h2")).toHaveText(/^INV-\d{4}$/);
  await expect(page.getByRole("dialog", { name: "Edit invoice" })).toBeHidden();
  await expect(page.locator(".invoice-document .sheet-dates")).toContainText(
    dateOn(0),
  );
  await expect(page.locator(".invoice-document .sheet-dates")).toContainText(
    dateOn(30),
  );
  await expect(page.locator(".page-title .badge")).toHaveText("Issued");

  expect(consoleErrors()).toEqual([]);
});

test("an issued invoice offers nothing that changes it, and the API refuses", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);
  const deal = await createWonDeal(request, "E2E frozen invoice", 500_000);
  const invoiceId = await issueInvoice(request, deal.id, isoDaysFromNow(-5));

  await page.goto(`/money/invoices/${invoiceId}`);
  const number = await pageHeading(page);
  expect(number).toMatch(/^INV-\d{4}$/);

  const actions = page.locator(".invoice-actions");
  await expect(actions.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(actions.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(actions.getByRole("button", { name: "Void" })).toBeVisible();
  await expect(
    actions.getByRole("button", { name: "Download PDF" }),
  ).toBeVisible();

  const changed = await request.put(`/api/invoices/${invoiceId}`, {
    data: {
      lines: [
        {
          product_id: null,
          description: "Changed",
          quantity: 1,
          unit_price_cents: 1,
        },
      ],
    },
  });
  expect(changed.status()).toBe(409);
  const removed = await request.delete(`/api/invoices/${invoiceId}`);
  expect(removed.status()).toBe(409);

  expect(consoleErrors()).toEqual([]);
});

test("Download PDF saves a file named after the invoice's number", async ({
  page,
  request,
}) => {
  await signIn(page);
  const deal = await createWonDeal(request, "E2E pdf deal", 250_000);
  const invoiceId = await issueInvoice(request, deal.id, isoDaysFromNow(-2));

  await page.goto(`/money/invoices/${invoiceId}`);
  const number = await pageHeading(page);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);

  expect(download.suggestedFilename()).toBe(`${number}.pdf`);
});

test("voiding keeps the number and frees the deal for a replacement", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);
  const deal = await createWonDeal(request, "E2E voided invoice", 120_000);
  const invoiceId = await issueInvoice(request, deal.id, isoDaysFromNow(-1));

  await page.goto(`/money/invoices/${invoiceId}`);
  const number = await pageHeading(page);

  await page.getByRole("button", { name: "Void" }).click();
  const confirm = page.getByRole("alertdialog");
  await confirm.getByRole("button", { name: "Void" }).click();

  await expect(page.locator(".invoice-sheet .sheet-mark")).toHaveText("VOID");
  await expect(page.getByRole("heading", { name: number })).toBeVisible();
  await expect(page.locator(".page-title .badge")).toHaveText("Void");

  // The deal takes a replacement: only one non-void invoice can hold it.
  await page.goto(`/deals/${deal.id}`);
  await expect(
    page.getByRole("button", { name: "Create invoice" }),
  ).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

test("the invoice opens from the Invoices tab, its panels, and the tab searches and filters", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);
  const deal = await createWonDeal(request, "E2E listed invoice", 640_000);
  await issueInvoice(request, deal.id, isoDaysFromNow(-40));

  await page.goto("/money/invoices");
  for (const heading of [
    "Number",
    "Organization",
    "Deal",
    "Issued",
    "Due",
    "Total",
    "Balance",
    "Status",
  ]) {
    await expect(
      page.getByRole("columnheader", { name: new RegExp(`^${heading}`) }),
    ).toBeVisible();
  }
  await expect(page.getByRole("button", { name: /Add/ })).toHaveCount(0);

  await page.getByLabel("Search invoices").fill("E2E listed invoice");
  await expect(page.locator(".data-table tbody tr")).toHaveCount(1);
  await page.getByLabel("Search invoices").fill("");
  await page.getByLabel("Status").selectOption("overdue");
  const overdueRows = await page.locator(".data-table tbody tr").count();
  expect(overdueRows).toBeGreaterThan(0);
  await expect(
    page.locator(".data-table tbody tr", { hasText: "E2E listed invoice" }),
  ).toBeVisible();
  await page.getByLabel("Status").selectOption("");

  await page
    .locator(".data-table tbody tr", { hasText: "E2E listed invoice" })
    .getByRole("button", { name: "View" })
    .click();
  await expect(page.locator(".page-title h2")).toHaveText(/^INV-\d{4}$/);
  const number = await pageHeading(page);

  await page.goto(`/deals/${deal.id}`);
  await expect(page.locator(".invoice-panel")).toContainText(number);

  await page.goto(`/organizations/${deal.organization_id}`);
  await expect(page.locator(".invoice-panel")).toContainText(number);

  expect(consoleErrors()).toEqual([]);
});

test("an invoice from a quote carries its link, and the rate notice names both rates", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);

  // An accepted quote of our own, and the invoice it makes.
  const deals = (await (await request.get("/api/deals")).json()) as {
    id: number;
    stage: string;
  }[];
  const deal = deals.find((row) => row.stage === "Proposal");
  expect(deal, "the sample has an open deal to quote").toBeTruthy();
  const products = (await (await request.get("/api/products")).json()) as {
    id: number;
    active: boolean;
  }[];
  const product = products.find((row) => row.active);
  const quote = (await (
    await request.post("/api/quotes", {
      data: {
        deal_id: deal!.id,
        valid_until: null,
        lines: [
          {
            product_id: product!.id,
            description: null,
            quantity: 2,
            unit_price_cents: 7_500,
          },
        ],
      },
    })
  ).json()) as { id: number; number: string };
  expect((await request.post(`/api/quotes/${quote.id}/send`)).status()).toBe(
    200,
  );
  expect((await request.post(`/api/quotes/${quote.id}/accept`)).status()).toBe(
    200,
  );
  const invoice = (await (
    await request.post("/api/invoices", { data: { quote_id: quote.id } })
  ).json()) as { id: number; quote_id: number | null };
  expect(invoice.quote_id).toBe(quote.id);

  await page.goto(`/money/invoices/${invoice.id}`);
  const settings = (await (await request.get("/api/settings")).json()) as {
    tax_rate_thousandths: number;
  };
  const original = settings.tax_rate_thousandths;
  const moved = original === 10_000 ? 5_000 : 10_000;
  const notice = page.locator(".quote-rate-notice");

  // The invoice links back to the quote, and the document carries no notice
  // while the rates still match.
  await expect(page.getByRole("link", { name: quote.number })).toBeVisible();
  await expect(notice).toHaveCount(0);

  // Settings moves: the draft's notice appears and names both rates.
  await setTaxRate(request, moved);
  await page.reload();
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText(`${percent(original)}%`);
  await expect(notice).toContainText(`${percent(moved)}%`);
  await expect(
    page.locator(".invoice-document .quote-rate-notice"),
  ).toHaveCount(0);

  // The deal-made invoice on the same seed says nothing of the sort.
  const seeded = (await (await request.get("/api/invoices")).json()) as {
    id: number;
    quote_id: number | null;
    status: string;
  }[];
  const dealMade = seeded.find(
    (row) => row.quote_id === null && row.status === "draft",
  );
  expect(dealMade, "the sample has a deal-made draft").toBeTruthy();
  await page.goto(`/money/invoices/${dealMade!.id}`);
  await expect(
    page.getByRole("heading", { name: "Draft invoice" }),
  ).toBeVisible();
  await expect(notice).toHaveCount(0);

  // Restoring the rate clears the notice again...
  await page.goto(`/money/invoices/${invoice.id}`);
  await setTaxRate(request, original);
  await page.reload();
  await expect(notice).toHaveCount(0);

  // ...and issuing takes it away for good, with the rates still apart.
  await setTaxRate(request, moved);
  await page.reload();
  await expect(notice).toContainText(`${percent(moved)}%`);
  const issued = await request.post(`/api/invoices/${invoice.id}/issue`, {
    data: { issue_date: isoDaysFromNow(0) },
  });
  expect(issued.ok(), await issued.text()).toBe(true);
  await page.reload();
  await expect(notice).toHaveCount(0);
  await expect(
    page.locator(".invoice-document .quote-rate-notice"),
  ).toHaveCount(0);
  await setTaxRate(request, original);

  expect(consoleErrors()).toEqual([]);
});

test("the invoice's Accounting panel shows its issue entry and each payment's", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page);
  const deal = await createWonDeal(request, "E2E panel invoice", 100_000);
  const invoiceId = await issueInvoice(request, deal.id, isoDaysFromNow(-3));

  await page.goto(`/money/invoices/${invoiceId}`);
  const panel = page.locator("section.panel", {
    has: page.getByRole("heading", { name: "Accounting" }),
  });
  await expect(panel).toBeVisible();
  // The issue entry, with its debit and credit totals equal at the foot.
  await expect(panel.locator(".entry")).toHaveCount(1);
  const totals = await panel
    .locator(".entry")
    .first()
    .locator("tfoot td")
    .allInnerTexts();
  expect(totals).toHaveLength(2);
  expect(totals[0]).toBe(totals[1]);

  // Recording a payment adds its entry to the panel at once, under the
  // payment that made it.
  await page.getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("dialog", { name: "Record payment" });
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(dialog).toBeHidden();

  await expect(panel.getByRole("heading", { name: /^Payment / })).toBeVisible();
  await expect(panel.locator(".entry")).toHaveCount(2);

  expect(consoleErrors()).toEqual([]);
});
