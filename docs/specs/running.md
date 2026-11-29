# Spec: Running it

- One documented command starts it, working on Mac, Linux and Windows; it runs in the latest Chrome or Edge. There are two ways to run it: `npm run dev` runs it on this computer with the sample data, signing in as one of the made-up teammates, and never touches Supabase; `npm start` builds the frontend and runs it the way Render does, against Supabase, which needs an internet connection. The tests run on this computer, without one.
- Every change is kept: it's still there after a browser refresh, and every time the app starts it shows every change made before.
- One documented command resets the data to the sample data, including the company settings with their logo, design and opening cash balance, the invoices and their payments, the quotes, the bills and the quote and invoice counts, to start again from scratch; it asks for confirmation before wiping anything.

## Sample data

Accountable comes with realistic sample data, so every screen looks alive the first time it starts: eighteen organizations across several industries and a handful more added for the bills — a software vendor, a contractor and an office landlord — twenty-four contacts at every status, thirty deals at every stage (including twelve won across the last twelve months, eight open in Proposal or Negotiation, deals expected to close in the months ahead and a few running late), activities with some follow-ups due soon and some overdue, and a dozen products with realistic prices that fit the sample deals, such as licenses, support plans and training days (ten active, two archived). Quotes are built from those products: on the open deals in Proposal and Negotiation, some drafts, some sent, one or two expired and one declined, and an accepted quote on every won deal from the last three months, its subtotal before tax exactly that deal's value. Every won deal of the last twelve months has its invoice, its lines adding up to its deal's value: the invoice bills the same lines the accepted quote offered where the deal has one — and the two are linked, so the quote opens its invoice and the invoice its quote — and one line for the whole deal's value where it does not. Most are paid, some part paid, some overdue by different numbers of days, and a few are drafts, with payments spread across the year so the dashboard's Money section is full from the first visit. The deals, the quotes and the invoices tell one story, so the dashboard's figures agree with each other: what was won is what was invoiced, and what came in plus what is still owed is what was issued. The organizations with invoices carry billing addresses. Bills come from those suppliers over the last twelve months: regular monthly bills and the occasional large one, most paid with the day each was paid, some unpaid and a few overdue, so the Bills tab and the dashboard's Money section look full too. Every sample record shows which made-up teammate added it, and some show a different teammate as who last changed them. The company settings start filled in for Brightloop, the business the sample team works for, with a made-up teammate as the last person to change them, its logo, a chosen invoice design and an opening cash balance dated before the cash flow chart's first month, so the chart shows a full year of history and three months of forecast from the first visit; a database with no settings row gets them on its next start.

When Supabase is empty, the app seeds it with this sample data the way it seeds a new database, and `npm run seed` drops and reloads it there. The contents of an old local SQLite file are never migrated.

## Deployed

- The app deploys to Render's free plan as one web service: FastAPI serves the built frontend and the API, migrations run when it starts, and it answers at its onrender.com address.
- A `render.yaml` describes it. The Supabase settings are entered in Render, not written in the file; locally they live in `.env`.

## Design decisions

Points this spec fixes:

12. **One web service, settings in Render.** Render runs one web service that serves the built frontend and the API and runs the migrations on start, described by `render.yaml`; the Supabase settings are entered in Render and never written into the file.
