"""The cash flow chart's figures: money in and money out per month, the
balance line from the opening pair, and where what is still owed is expected
to land.

Every figure is worked out when the dashboard loads and nothing is stored
(dashboard decisions 24 to 26). The dates are plain calendar dates: the
balance at a month's end is the opening balance plus every payment received,
less every bill paid, from the date it applies to up to that month's end,
capped at today — so the whole past counts, not only the charted months —
and the forecast expects nothing before tomorrow. A pair dated after today
has not started: no line and no forecast until its day arrives.
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import func, select

from app import db, documents, invoice_state
from app import months as month_buckets
from app.stats import OPEN_STAGES, expected_revenue


def summary(conn, today: date) -> dict:
    """Every figure the chart draws, against the dashboard's one connection."""
    starts = month_buckets.last_month_starts(today)
    settings = documents.current_settings(conn)
    opening = _opening_pair(settings)
    if opening is not None and opening[1] > today:
        # The pair applies from its own day: until then there is no balance to
        # draw and none to forecast from (dashboard decision 24).
        opening = None
    lower = starts[0] if opening is None else min(starts[0], opening[1])
    received = _cash(conn, db.payments.c.paid_on, db.payments.c.amount_cents, lower)
    spent = _cash(conn, db.bills.c.paid_date, db.bills.c.total_cents, lower)
    events = received + [(day, -cents) for day, cents in spent]
    months = _months(starts, received, spent, events, opening, today)
    if opening is None:
        return {"months": months, "today_cents": None, "forecast": [], "deals": []}
    today_cents = opening[0] + _since(events, opening[1], today)
    return {
        "months": months,
        "today_cents": today_cents,
        "forecast": _forecast_months(conn, today, today_cents),
        "deals": _likely_deals(
            conn, settings, month_buckets.forecast_month_ends(today)
        ),
    }


def _opening_pair(settings: dict) -> tuple[int, date] | None:
    """The pair as stored: both filled or neither (nothing invalid is stored)."""
    cents = settings.get("opening_balance_cents")
    day = settings.get("opening_balance_date")
    if cents is None or day is None:
        return None
    return int(cents), day


def _cash(conn, day_column, amount_column, lower: date) -> list[tuple[date, int]]:
    """Each cash event on or after ``lower``, as its day and its cents.

    The bills side runs on paid dates, so an unpaid bill's ``NULL`` paid date
    never reaches the comparison and lands in no bar — the same rule
    ``bill_status`` calls paid.
    """
    rows = conn.execute(select(day_column, amount_column).where(day_column >= lower))
    return [(day, int(amount)) for day, amount in rows]


def _since(events: list[tuple[date, int]], opening_day: date, upto: date) -> int:
    """Everything from the opening day through ``upto``, the opening day itself
    included: the balance is the cash at the end of that day."""
    return sum(amount for day, amount in events if opening_day <= day <= upto)


def _totals_by_month(
    events: list[tuple[date, int]], starts: list[date]
) -> dict[str, int]:
    """Each event's cents in the month its own day falls, over the chart's buckets."""
    totals = {month_buckets.month_key(start): 0 for start in starts}
    for day, amount in events:
        key = month_buckets.month_key(day)
        if key in totals:
            totals[key] += amount
    return totals


def _balance_points(
    starts: list[date],
    events: list[tuple[date, int]],
    opening: tuple[int, date] | None,
    today: date,
) -> list[int | None]:
    """The balance at each month's end, from the opening month onward and not
    before it; a month that has not run yet counts only up to today."""
    if opening is None:
        return [None] * len(starts)
    opening_cents, opening_day = opening
    points: list[int | None] = []
    for start in starts:
        end = month_buckets.month_end(start)
        if end < opening_day:
            points.append(None)
            continue
        points.append(opening_cents + _since(events, opening_day, min(end, today)))
    return points


def _months(
    starts: list[date],
    received: list[tuple[date, int]],
    spent: list[tuple[date, int]],
    events: list[tuple[date, int]],
    opening: tuple[int, date] | None,
    today: date,
) -> list[dict]:
    """The 12 buckets: the money in and out of each, and its month-end balance."""
    incoming = _totals_by_month(received, starts)
    outgoing = _totals_by_month(spent, starts)
    balances = _balance_points(starts, events, opening, today)
    return [
        {
            "month": month_buckets.month_key(start),
            "money_in_cents": incoming[month_buckets.month_key(start)],
            "money_out_cents": outgoing[month_buckets.month_key(start)],
            "balance_cents": balance,
        }
        for start, balance in zip(starts, balances)
    ]


def _landing(day: date, ends: list[date]) -> int | None:
    """Which forecast month end the day lands on, or none after the last."""
    for index, end in enumerate(ends):
        if day <= end:
            return index
    return None


def _forecast_months(conn, today: date, today_cents: int) -> list[dict]:
    """The three month ends from today's balance, each with what lands in it."""
    ends = month_buckets.forecast_month_ends(today)
    invoices = _expected_invoices(conn, today, ends)
    bills = _expected_bills(conn, today, ends)
    return _forecast_rows(ends, today_cents, invoices, bills)


def _forecast_rows(
    ends: list[date],
    today_cents: int,
    invoices: list[tuple[int, dict]],
    bills: list[tuple[int, dict]],
) -> list[dict]:
    """Carry each month's arrivals onto the balance: this end is today's
    balance plus the invoices expected up to it, less the bills expected by
    then. The bills leave the account, the way the solid line counts them."""
    months = []
    running = today_cents
    for index, end in enumerate(ends):
        month_invoices = [row for landing, row in invoices if landing == index]
        month_bills = [row for landing, row in bills if landing == index]
        running += sum(row["balance_cents"] for row in month_invoices)
        running -= sum(row["total_cents"] for row in month_bills)
        months.append(
            {
                "end_date": end,
                "balance_cents": running,
                "invoices": month_invoices,
                "bills": month_bills,
            }
        )
    return months


def _expected_invoices(conn, today: date, ends: list[date]) -> list[tuple[int, dict]]:
    """Each open invoice's unpaid balance, on its due date shifted by how late
    that customer usually pays, and never before tomorrow."""
    paid = _paid_totals(conn)
    lateness, all_customers = _payment_lateness(conn)
    rows = conn.execute(
        select(
            db.invoices.c.id,
            db.invoices.c.organization_id,
            db.invoices.c.number,
            db.invoices.c.due_date,
            db.invoices.c.total_cents,
        ).where(db.invoices.c.status == invoice_state.ISSUED)
    )
    tomorrow = today + timedelta(days=1)
    expected = []
    for invoice_id, organization_id, number, due_date, total_cents in rows:
        balance = invoice_state.balance(int(total_cents or 0), paid.get(invoice_id, 0))
        if balance <= 0 or due_date is None:
            continue  # settled in full, or with no date to expect it on
        days_late = lateness.get(organization_id, all_customers)
        day = max(due_date + timedelta(days=days_late), tomorrow)
        landing = _landing(day, ends)
        if landing is not None:
            expected.append(
                (
                    landing,
                    {
                        "number": number,
                        "expected_date": day,
                        "balance_cents": balance,
                    },
                )
            )
    return expected


def _paid_totals(conn) -> dict[int, int]:
    """What has been paid against each invoice, in cents."""
    rows = conn.execute(
        select(
            db.payments.c.invoice_id,
            func.sum(db.payments.c.amount_cents),
        ).group_by(db.payments.c.invoice_id)
    )
    return {invoice_id: int(total) for invoice_id, total in rows}


def _payment_lateness(conn) -> tuple[dict[int, int], int]:
    """Days late per customer over the invoices they paid in full — signed, so
    paying early is negative — and the average over every customer's, for a
    customer with none of their own."""
    rows = conn.execute(
        select(
            db.invoices.c.id,
            db.invoices.c.organization_id,
            db.invoices.c.due_date,
            db.invoices.c.total_cents,
            db.payments.c.paid_on,
            db.payments.c.amount_cents,
        )
        .join(db.payments, db.payments.c.invoice_id == db.invoices.c.id)
        .where(db.invoices.c.status == invoice_state.ISSUED)
        .order_by(db.invoices.c.id, db.payments.c.paid_on)
    )
    settled = _settled_days_late(rows)
    per_customer: dict[int, list[int]] = {}
    for organization_id, days in settled:
        per_customer.setdefault(organization_id, []).append(days)
    all_days = [days for _, days in settled]
    return (
        {customer: _average(days) for customer, days in per_customer.items()},
        _average(all_days),
    )


def _settled_days_late(rows) -> list[tuple[int, int]]:
    """Each invoice paid in full, as its customer and the days between its due
    date and the payment that settled it (the rows arrive in that date's order)."""
    invoices: dict[int, dict] = {}
    for invoice_id, organization_id, due_date, total_cents, paid_on, amount in rows:
        record = invoices.setdefault(
            invoice_id,
            {
                "organization_id": organization_id,
                "due_date": due_date,
                "total_cents": int(total_cents or 0),
                "paid": 0,
                "settled_on": None,
            },
        )
        if record["settled_on"] is None:
            record["paid"] += int(amount)
            if record["paid"] >= record["total_cents"]:
                record["settled_on"] = paid_on
    return [
        (record["organization_id"], (record["settled_on"] - record["due_date"]).days)
        for record in invoices.values()
        if record["settled_on"] is not None and record["due_date"] is not None
    ]


def _average(days: list[int]) -> int:
    """The mean in whole days, signed: 10 and 0 late is 5, -4 and 0 is -2."""
    if not days:
        return 0
    return int(sum(days) / len(days))


def _expected_bills(conn, today: date, ends: list[date]) -> list[tuple[int, dict]]:
    """Each unpaid bill's total on its due date, never before tomorrow.

    Unpaid is "paid date not set" — the rule ``bill_status`` calls paid —
    and a bill with no due date has nowhere to be expected.
    """
    rows = conn.execute(
        select(
            db.bills.c.due_date,
            db.bills.c.total_cents,
            db.organizations.c.name.label("supplier"),
        )
        .select_from(
            db.bills.join(
                db.organizations,
                db.bills.c.organization_id == db.organizations.c.id,
            )
        )
        .where(db.bills.c.paid_date.is_(None))
    )
    tomorrow = today + timedelta(days=1)
    expected = []
    for due_date, total_cents, supplier in rows:
        if due_date is None:
            continue
        day = max(due_date, tomorrow)
        landing = _landing(day, ends)
        if landing is not None:
            expected.append(
                (
                    landing,
                    {
                        "supplier": supplier,
                        "due_date": due_date,
                        "expected_date": day,
                        "total_cents": int(total_cents),
                    },
                )
            )
    return expected


def _likely_deals(conn, settings: dict, ends: list[date]) -> list[dict]:
    """The band's own data: open deals as value times probability, expected on
    the close date plus the payment terms — never part of the balance line."""
    rows = conn.execute(
        select(
            db.deals.c.name,
            db.deals.c.value_cents,
            db.deals.c.probability,
            db.deals.c.close_date,
        ).where(db.deals.c.stage.in_(OPEN_STAGES))
    )
    terms = int(settings["payment_terms_days"])
    deals = []
    for name, value_cents, probability, close_date in rows:
        if close_date is None:
            continue
        day = close_date + timedelta(days=terms)
        landing = _landing(day, ends)
        if landing is None:
            continue
        deals.append(
            {
                "name": name,
                "expected_date": day,
                "expected_cents": expected_revenue(int(value_cents), int(probability)),
            }
        )
    return sorted(deals, key=lambda deal: deal["expected_date"])
