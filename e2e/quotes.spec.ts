import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { resetSampleData, signIn, test, watchConsole } from "./helpers";

// Each test resets the sample data first, because every one of them changes it.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  resetSampleData();
  await signIn(page);
});

interface Row {
  id: number;
  number: string;
  deal_id: number;
  deal_name: string;
  deal_stage: string;
  status: string;
  invoice_id: number | null;
  subtotal_cents: number;
  total_cents: number;
  valid_until: string;
}

/** One line as the two documents draw it: description, quantity, price, amount. */
interface Cells {
  description: string;
  quantity: string;
  price: string;
  amount: string;
}

interface Totals {
  draft: number;
  sent: number;
  expired: number;
  accepted: number;
  declined: number;
}

function usd(cents: number): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

async function quotes(request: APIRequestContext): Promise<Row[]> {
  const reply = await request.get("/api/quotes");
  return ((await reply.json()) as { quotes: Row[] }).quotes;
}

async function totals(request: APIRequestContext): Promise<Totals> {
  const reply = await request.get("/api/quotes");
  return ((await reply.json()) as { totals: Totals }).totals;
}

/** The quote's lines as its own document shows them. */
async function quoteLineCells(page: Page): Promise<Cells[]> {
  return page.locator(".quote-document-lines tbody tr").evaluateAll((rows) =>
    rows.map((row) => {
      const cells = Array.from(row.querySelectorAll("td")).map(
        (cell) => cell.textContent?.trim() ?? "",
      );
      return {
        description: cells[1],
        quantity: cells[2],
        price: cells[3],
        amount: cells[4],
      };
    }),
  );
}

/** The invoice's lines as its sheet shows them. */
async function invoiceLineCells(page: Page): Promise<Cells[]> {
  return page.locator(".sheet-lines tbody tr").evaluateAll((rows) =>
    rows.map((row) => {
      const cells = Array.from(row.querySelectorAll("td")).map(
        (cell) => cell.textContent?.trim() ?? "",
      );
      return {
        description: cells[0],
        quantity: cells[1],
        price: cells[2],
        amount: cells[3],
      };
    }),
  );
}

function kpi(page: Page, label: string) {
  return page.locator(".kpi").filter({ hasText: label }).locator(".kpi-value");
}

function quoteRow(page: Page, number: string) {
  return page.locator("tbody tr", { hasText: number });
}

test("the Quotes tab shows the five totals and the seeded quotes", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const rows = await quotes(request);
  const sums = await totals(request);

  await page.goto("/money/quotes");

  for (const [label, amount] of [
    ["Draft", sums.draft],
    ["Sent", sums.sent],
    ["Expired", sums.expired],
    ["Accepted", sums.accepted],
    ["Declined", sums.declined],
  ] as const) {
    await expect(kpi(page, label)).toHaveText(usd(amount));
  }
  await expect(page.locator("tbody tr")).toHaveCount(rows.length);
  await expect(quoteRow(page, "QT-0004")).toContainText("Expired");
  await expect(quoteRow(page, "QT-0001")).toContainText("Accepted");
  await expect(page.getByRole("button", { name: "New quote" })).toHaveCount(0);

  // The five totals read across the top: one row of five, never wrapped.
  const cardTops = await page
    .locator(".kpi-grid > .kpi")
    .evaluateAll((cards) =>
      cards.map((card) => Math.round(card.getBoundingClientRect().y)),
    );
  expect(cardTops).toHaveLength(5);
  expect(new Set(cardTops).size).toBe(1);

  // The table's own box searches this table's quotes.
  const search = page.locator(".table-toolbar input[type='search']");
  await search.fill("Delta");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(quoteRow(page, "QT-0011")).toContainText("Delta renewal");
  await search.fill("");
  await expect(page.locator("tbody tr")).toHaveCount(rows.length);

  // Clicking a heading sorts by that column.
  await page.getByRole("button", { name: "Total", exact: true }).click();
  await expect(page.locator("tbody tr").first()).toContainText("QT-0007"); // $646.72, the smallest total

  expect(consoleErrors()).toEqual([]);
});

test("a draft opens with the company's details and its lines, and has no PDF", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const draft = (await quotes(request)).find((row) => row.status === "draft");
  expect(draft).toBeTruthy();
  const detail = (await (
    await request.get(`/api/quotes/${draft?.id}`)
  ).json()) as {
    company: { name: string; address: string | null };
    contact_name: string | null;
  };

  await page.goto(`/money/quotes/${draft?.id}`);
  await expect(
    page.getByRole("heading", { name: draft!.number }),
  ).toBeVisible();
  await expect(
    page.getByText(detail.company.name, { exact: true }),
  ).toBeVisible();
  if (detail.company.address) {
    await expect(
      page.getByText(detail.company.address, { exact: true }),
    ).toBeVisible();
  }
  if (detail.contact_name) {
    await expect(page.locator(".quote-document")).toContainText(
      detail.contact_name,
    );
  }
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();

  const refused = await request.get(`/api/quotes/${draft?.id}/pdf`);
  expect(refused.status()).toBe(400);

  expect(consoleErrors()).toEqual([]);
});

test("a quote from a deal comes together beside the preview and edits again", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const dealId = (await quotes(request)).find(
    (row) => row.deal_name === "Cobalt records migration",
  )!.deal_id;

  await page.goto(`/deals/${dealId}`);
  await expect(quoteRow(page, "QT-0010")).toBeVisible();

  await page.getByRole("button", { name: "New quote" }).click();
  const dialog = page.getByRole("dialog", { name: "New quote" });
  await dialog.getByLabel("Product").selectOption({ label: "Data migration" });
  await dialog.getByLabel("Product").selectOption({ label: "Custom report" });
  const lines = dialog.locator(".quote-form-line");
  await expect(lines).toHaveCount(2);
  await lines.nth(0).getByLabel("Quantity").fill("2");
  await lines.nth(0).getByLabel("Description").fill("In two passes.");
  await lines.nth(1).getByLabel("Unit price (USD)").fill("700");

  // The preview and the form's totals add up the same: $3,600.00 + $700.00.
  const preview = dialog.locator(".quote-document");
  await expect(preview).toContainText("$3,600.00");
  await expect(preview).toContainText("$700.00");
  await expect(preview).toContainText("Subtotal$4,300.00");
  await expect(preview).toContainText("Sales tax (8.875%)$381.63");
  await expect(preview).toContainText("Total$4,681.63");
  await expect(dialog.locator(".quote-form-totals")).toContainText(
    "Total$4,681.63",
  );

  // The actions stay inside the dialog even when its content is tall: no
  // scrolling inside it to reach them (a ui-check finding, fixed 2026-11-27).
  const dialogBox = (await dialog.boundingBox())!;
  for (const name of ["Cancel", "Add"] as const) {
    const box = (await dialog
      .getByRole("button", { name, exact: true })
      .boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(
      dialogBox.y + dialogBox.height + 1,
    );
  }

  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog).toHaveCount(0);
  const created = (await quotes(request)).find(
    (row) => row.number === "QT-0013",
  );
  expect(created?.total_cents).toBe(468_163);
  await expect(quoteRow(page, "QT-0013")).toContainText("$4,681.63");

  // The Quotes list shows it too.
  await page.goto("/money/quotes");
  await expect(quoteRow(page, "QT-0013")).toContainText("$4,681.63");

  // Editing the draft moves its totals.
  await page.goto(`/money/quotes/${created?.id}`);
  await page.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit quote" });
  const editBox = (await edit.boundingBox())!;
  for (const name of ["Cancel", "Save"] as const) {
    const box = (await edit
      .getByRole("button", { name, exact: true })
      .boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(
      editBox.y + editBox.height + 1,
    );
  }
  await edit
    .locator(".quote-form-line")
    .first()
    .getByLabel("Quantity")
    .fill("3");
  await edit.getByRole("button", { name: "Save" }).click();
  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.locator(".quote-document")).toContainText("Total$6,641.38");

  // A later product change leaves the quote's line alone.
  const products = (await (await request.get("/api/products")).json()) as {
    id: number;
    name: string;
  }[];
  const product = products.find((row) => row.name === "Data migration")!;
  await request.put(`/api/products/${product.id}`, {
    data: {
      name: "Data migration",
      description: null,
      price_cents: 999_999,
    },
  });
  await page.reload();
  await expect(page.locator(".quote-document")).toContainText("$1,800.00");
  await expect(page.locator(".quote-document")).toContainText("Total$6,641.38");

  expect(consoleErrors()).toEqual([]);
});

test("sending freezes a quote and accepting it wins the deal", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const rows = await quotes(request);
  const sent = rows.find((row) => row.status === "sent")!;
  const second = (await (
    await request.post("/api/quotes", {
      data: {
        deal_id: sent.deal_id,
        valid_until: null,
        lines: [
          {
            product_id: 1,
            description: null,
            quantity: 1,
            unit_price_cents: 10_000,
          },
        ],
      },
    })
  ).json()) as { id: number };
  await request.post(`/api/quotes/${second.id}/send`);

  await page.goto(`/money/quotes/${sent.id}`);
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  const refused = await request.put(`/api/quotes/${sent.id}`, {
    data: { valid_until: null, lines: [] },
  });
  expect(refused.status()).toBe(400);
  expect((await refused.json()).detail).toBe("Only a draft can be changed.");

  const dealsBefore = (await (await request.get("/api/deals")).json()) as {
    id: number;
    stage: string;
  }[];
  const stageBefore = dealsBefore.find((row) => row.id === sent.deal_id)!.stage;

  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".badge-positive")).toHaveText("Accepted");

  const deals = (await (await request.get("/api/deals")).json()) as {
    id: number;
    stage: string;
    value_cents: number;
  }[];
  const deal = deals.find((row) => row.id === sent.deal_id)!;
  const dollars = Math.round(sent.subtotal_cents / 100) * 100;
  expect(deal.stage).toBe("Won");
  expect(deal.value_cents).toBe(dollars);

  await page.goto(`/deals/${sent.deal_id}`);
  await expect(page.locator(".badge-Won")).toBeVisible();
  await expect(
    page.getByText(`Moved from ${stageBefore} to Won`),
  ).toBeVisible();
  await expect(page.getByText("alex@brightloop.example").first()).toBeVisible();

  const again = await request.post(`/api/quotes/${second.id}/accept`);
  expect(again.status()).toBe(400);
  expect((await again.json()).detail).toBe(
    "This deal already has an accepted quote.",
  );

  expect(consoleErrors()).toEqual([]);
});

test("an expired quote counts as expired and can still be answered or copied", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const sums = await totals(request);

  await page.goto("/money/quotes");
  await expect(kpi(page, "Expired")).toHaveText(usd(sums.expired));
  await expect(quoteRow(page, "QT-0004")).toContainText("Expired");

  await quoteRow(page, "QT-0004").getByRole("link").click();
  await expect(page.getByRole("heading", { name: "QT-0004" })).toBeVisible();
  await expect(page.locator(".badge-negative")).toHaveText("Expired");
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.locator(".badge-negative")).toHaveText("Declined");

  // The other expired quote copies to a fresh draft while the original stands.
  await page.goto("/money/quotes");
  await quoteRow(page, "QT-0003").getByRole("link").click();
  await expect(page.getByRole("heading", { name: "QT-0003" })).toBeVisible();
  await expect(page.locator(".badge-negative")).toHaveText("Expired");
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("heading", { name: "QT-0013" })).toBeVisible();
  await expect(page.locator(".badge-neutral")).toHaveText("Draft");
  const rows = await quotes(request);
  const original = rows.find((row) => row.number === "QT-0003")!;
  expect(original.status).toBe("expired");

  expect(consoleErrors()).toEqual([]);
});

test("the PDF downloads for a sent quote, and nothing is ever deleted", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);
  const sent = (await quotes(request)).find((row) => row.status === "sent")!;

  await page.goto(`/money/quotes/${sent.id}`);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`${sent.number}.pdf`);
  const pdf = await request.get(`/api/quotes/${sent.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  const removed = await request.delete(`/api/quotes/${sent.id}`);
  expect(removed.status()).toBe(405);
  expect((await request.get(`/api/quotes/${sent.id}`)).status()).toBe(200);

  // The numbers carry on after the sample's.
  const created = (await (
    await request.post("/api/quotes", {
      data: {
        deal_id: sent.deal_id,
        valid_until: null,
        lines: [
          {
            product_id: 1,
            description: null,
            quantity: 1,
            unit_price_cents: 10_000,
          },
        ],
      },
    })
  ).json()) as { number: string };
  expect(created.number).toBe("QT-0013");

  expect(consoleErrors()).toEqual([]);
});

test("an accepted quote makes its invoice, and the two link to each other", async ({
  page,
  request,
}) => {
  const consoleErrors = watchConsole(page);

  // The sample's accepted quote whose invoice is still a draft: deleting it
  // frees the quote to make its invoice again through the page.
  const linked = (await quotes(request)).filter(
    (row) => row.status === "accepted" && row.invoice_id !== null,
  );
  expect(linked.length, "the sample's accepted quotes").toBeGreaterThan(1);
  let quote: Row | undefined;
  let draftId: number | undefined;
  for (const row of linked) {
    const invoice = (await (
      await request.get(`/api/invoices/${row.invoice_id}`)
    ).json()) as { id: number; status: string };
    if (invoice.status === "draft") {
      quote = row;
      draftId = invoice.id;
      break;
    }
  }
  expect(quote, "no accepted sample quote has a draft invoice").toBeTruthy();
  const detail = (await (
    await request.get(`/api/quotes/${quote!.id}`)
  ).json()) as { lines: { description: string | null }[] };
  expect(detail.lines.length).toBeGreaterThan(1);
  const invoicesBefore = (await (
    await request.get("/api/invoices")
  ).json()) as {
    id: number;
  }[];

  expect((await request.delete(`/api/invoices/${draftId}`)).status()).toBe(200);
  expect(
    (await quotes(request)).find((row) => row.id === quote!.id)?.invoice_id,
  ).toBeNull();

  // With no invoice and its deal still Won, the quote offers Create invoice.
  await page.goto(`/money/quotes/${quote!.id}`);
  await expect(
    page.getByRole("button", { name: "Create invoice" }),
  ).toBeVisible();
  const fromQuote = await quoteLineCells(page);
  expect(fromQuote).toHaveLength(detail.lines.length);

  await page.getByRole("button", { name: "Create invoice" }).click();

  // The draft opens with the quote's lines, quantities and prices on screen.
  await expect(page).toHaveURL(/\/money\/invoices\/\d+$/);
  await expect(
    page.getByRole("heading", { name: "Draft invoice" }),
  ).toBeVisible();
  expect(await invoiceLineCells(page)).toEqual(fromQuote);
  const invoiceId = Number(page.url().split("/").pop());
  const created = (await (
    await request.get(`/api/invoices/${invoiceId}`)
  ).json()) as { quote_id: number | null };
  expect(created.quote_id).toBe(quote!.id);

  // The invoice links back to the quote, and the click returns to it.
  const quoteLink = page.getByRole("link", { name: quote!.number });
  await expect(quoteLink).toBeVisible();
  await quoteLink.click();
  await expect(page).toHaveURL(new RegExp(`/money/quotes/${quote!.id}$`));

  // Back on the quote the same button opens the invoice instead of making one.
  await expect(
    page.getByRole("button", { name: "Open invoice" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open invoice" }).click();
  await expect(page).toHaveURL(new RegExp(`/money/invoices/${invoiceId}$`));

  // A second invoice from the same quote is refused and adds no row.
  const second = await request.post("/api/invoices", {
    data: { quote_id: quote!.id },
  });
  expect(second.status()).toBe(409);
  expect((await second.json()).detail).toBe(
    "This quote already has an invoice.",
  );
  const invoicesAfter = (await (await request.get("/api/invoices")).json()) as {
    id: number;
  }[];
  expect(invoicesAfter).toHaveLength(invoicesBefore.length);

  // The draft's editor opens on the quote's lines, held to its subtotal.
  await page.getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "Edit invoice" });
  await expect(editor.locator(".invoice-allocation")).toContainText(
    "Quote subtotal",
  );
  await expect(editor.locator(".invoice-allocation")).toContainText(
    "Still to allocate $0.00",
  );
  const rows = editor.locator(".invoice-line-table tbody tr");
  await expect(rows).toHaveCount(fromQuote.length);
  for (const [index, line] of fromQuote.entries()) {
    await expect(rows.nth(index).getByLabel("Description")).toHaveValue(
      line.description,
    );
    await expect(rows.nth(index).getByLabel("Unit price")).toHaveValue(
      line.price,
    );
  }

  expect(consoleErrors()).toEqual([]);
});
