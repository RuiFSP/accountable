# Spec: Accountable

Accountable as it stands today: the problem it solves, what it does and how it is built. This is the description of the product and the authority for what it is. Each change updates it so it describes the product after the change merges, and keeps its own intent and plan in `docs/changes/<branch name>/`.

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what we sell and at what price, what happened last with a customer, what needs doing next, what customers owe or who has paid and which of them has owed it for how long, what we owe our suppliers and when it's due and how late that is, and how much cash the business has and will have — or, behind it all, whether the business is making a profit, what it owns and owes on a given day, whether the figures add up the way an accountant would, which entries an invoice or a bill made, and how an account's balance has moved over time.

## What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a sales CRM, a price list, a quoting and invoicing tool, a record of the bills the business owes its suppliers and double-entry books kept behind every event that moves money, for a small team, on the web — a private Salesforce that does the everyday CRM essentials really well. It feels sharp, modern and professional, and is a pleasure to use — each section's code loads when its route is opened, so the sign-in screen comes up without waiting on any section's code, and a section whose code is still loading shows the muted "Loading…" line its pages already use.

- A small team shares one Accountable on the web: everyone signs in with an email and password and works on the same organizations, contacts, deals, products, quotes, invoices and bills.
- A quote turns the price list into an offer on a deal: pick products, set the quantities, watch the customer's document take shape beside the form, then send it as a PDF and record the answer. Accepting a quote wins the deal, and the accepted quote makes its invoice with one button.
- For a won deal you make the invoice — on the deal or from its accepted quote — issue it and record the payments as they arrive, and download the PDF the customer gets — and the dashboard's Money section shows what customers owe and how late they are.
- The bills the business receives from suppliers are recorded in Money: the list shows what is unpaid, what is overdue and what has been paid, and the dashboard shows what is owed and what is due next.
- The dashboard's cash flow chart shows the money in and the money out of each of the last 12 months and the cash balance at each month's end, and forecasts the next three month ends from the open invoices and the unpaid bills, with the likely deals as a lighter band behind a switch.
- The books are kept in double-entry behind the records: every event that moves money posts a journal entry, so Receivable matches the invoices, Payable matches the bills and the books balance the way an accountant would check them. The Accounting section holds the Journal — every entry, newest first, filtered by account and dates, searched by description or document number, each entry linking to the record it came from — and every account's ledger: its balance charted over the last 12 months, and every line that touched it with its running balance. Every invoice, payment and bill shows an Accounting panel with the entries it made, debits and credits in two columns with reversals marked. It also holds the Profit and loss report — a chart of the last 12 months above the statement of a chosen month, quarter or year, with the revenue, the expenses by category, the profit and the margin, each figure opening the entries behind it — and the Aged balances report: what customers owe and what the business owes its suppliers, each organization's money split into not yet due, 1 to 30, 31 to 60, 61 to 90 and over 90 days past due with a bar of those parts and a strip above the table naming each part with its total, the oldest money first, a totals row at the foot, an organization's open invoices or bills behind a click, and a date picker for an earlier day, its totals equal to Receivable and Payable on that day; and the Balance sheet report: what the business owns against what it owes and what belongs to the owner on a chosen day, two columns side by side — Cash and Receivable against Payable, Tax payable, Owner's equity and the profit to date — each column totalled at the foot with a clear mark when the two are equal and a plain line naming the difference when they are not, two stacked bars of the accounts in their own colors above the columns, a slider across the last 12 months stopping at each month's end and at today that redraws the bars and the figures for that day, and any figure opening the entries behind it up to that day. The backend works out any account's balance on a given date, its totals month by month, the entries behind any figure, the profit and loss figures for any range, the aged balances for any day on either side, and the balance sheet on a day — the two sides, the profit to date and their difference, read from the books as they stood at the end of it.
- The team also keeps the business's own details in one place — name, address, contact details, tax, payment terms, document number prefixes and the look of its documents — used on the quotes and invoices that go out.
- Supabase holds the data and signs people in; no other business systems are involved.

## Out of scope

Not part of this version: roles and permissions — everyone can do everything; signing up in the app itself, or with Google, magic links or a password reset — people are added in Supabase's dashboard; a layout for phones; AI features; email, calendar or phone integrations; currencies other than US dollars; using products on deals; emailing invoices, quotes or a page where the customer accepts one online; payment reminders or statements to customers, online payment, credit notes or refunds; purchase orders, receipts, approving or part-paying a bill, a scan of the bill, recurring bills; journal entries typed by hand, a chart of accounts anyone can change, closing a year, tax returns or claiming tax back on bills; stock levels, product categories, units of measure or variants; per-customer price lists or discounts; reports beyond profit and loss; comparing two dates side by side; financial ratios; budgets or comparing against a budget; a cash basis view; exporting or printing the profit and loss statement, the aged balances report or the balance sheet; tags or custom fields; changing the pipeline stages; importing or exporting data; more than one tax rate; bank accounts, bank feeds or reconciling with a bank statement; what-if scenarios, such as what happens if a big customer pays late; predicting bills that haven't arrived yet.

## Shared code

Each area keeps its own routes and pages. What every area needs lives above them, so no area imports another area's code: on the backend, `backend/app/records.py` holds the shared record helpers; on the frontend, shared UI sits in `frontend/src/components/` and shared logic in `frontend/src/lib/`, leaving `frontend/src/pages/` with only each area's own pages.

## Areas

One file per product area holds the detail behind this summary — the eight sections, the kinds of record, the quote and invoice documents, company settings, sign-in, the shared behaviour and the design — with each design decision filed under the area it applies to:

- [Dashboard](specs/dashboard.md): the landing page, how sales are going at a glance, what customers owe, and the cash flow chart with its forecast.
- [Organizations](specs/organizations.md): the companies we do business with, and the Organization record.
- [Contacts](specs/contacts.md): the people we deal with, including leads and customers, and the Contact record.
- [Deals](specs/deals.md): the potential sales and the Deal record.
- [Products](specs/products.md): the price list of what the business sells, and the Product record.
- [Pipeline](specs/pipeline.md): the deals as cards on a board, one column per stage.
- [Activities](specs/activities.md): the Activity record, activities and follow-ups.
- [Invoices](specs/invoices.md): the invoices for won deals, made on the deal or from its accepted quote, their payments and their PDFs, and the Invoice record.
- [Tables](specs/tables.md): the search boxes — the top bar's and each table's — sort, add, edit and delete (archive and restore for products, drafts only for invoices, no delete for quotes), and what deletion cascades to.
- [Money](specs/money.md): the home for quotes, invoices and bills, with a tab for each.
- [Quotes](specs/quotes.md): the offers sent to customers, tied to their deals, and their PDFs.
- [Bills](specs/bills.md): the bills the business receives from suppliers, and the Bill record.
- [Accounting](specs/accounting.md): the double-entry books kept behind every event that moves money, their fixed chart of accounts, the Journal and each account's ledger, the Accounting panel on every invoice, payment and bill, the Profit and loss, Balance sheet and Aged balances reports, and the checks that keep the figures true.
- [Company settings](specs/company-settings.md): the business's own details for its documents and the opening cash balance, edited from the user menu.
- [Sign-in](specs/sign-in.md): signing in and out, the user behind each record, and the menu under your initials.
- [Running it](specs/running.md): the two ways to run it, sample data, resetting and deploying.
- [Look and feel](specs/look-and-feel.md): the brand, light and dark modes and contrast.
- [Design](specs/design.md): architecture, data model, API and frontend.
