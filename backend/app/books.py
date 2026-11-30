"""The double-entry books: the fixed chart, how each event posts, how an undo
reverses, and the four reads the accounting routes serve.

An entry lands in the same transaction as the record it comes from, so neither
exists without the other. Entries are never updated or deleted: an undo mirrors
the legs of the entry it cancels, dated the day that entry carries rather than
the clock's, and names it in ``reverses_entry_id``.
"""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException
from sqlalchemy import exists, func, select

from app import db
from app import months as month_buckets

DEBIT = "debit"
CREDIT = "credit"

# The chart, fixed: twelve accounts, each with the nature its balance reads in.
# A debit-nature account holds what it is owed in debits less its credits; a
# credit-nature one holds credits less debits, so every balance reads as what
# the account holds in its own direction.
NATURES: dict[str, str] = {
    "cash": DEBIT,
    "receivable": DEBIT,
    "payable": CREDIT,
    "tax_payable": CREDIT,
    "owners_equity": CREDIT,
    "revenue": CREDIT,
    "expense_software": DEBIT,
    "expense_contractors": DEBIT,
    "expense_travel": DEBIT,
    "expense_office": DEBIT,
    "expense_marketing": DEBIT,
    "expense_other": DEBIT,
}

# One expense account for each bill category, keyed the way the bill stores it.
EXPENSE_ACCOUNTS: dict[str, str] = {
    "Software": "expense_software",
    "Contractors": "expense_contractors",
    "Travel": "expense_travel",
    "Office": "expense_office",
    "Marketing": "expense_marketing",
    "Other": "expense_other",
}

# The same six the other way round, to name a category from its account.
ACCOUNT_CATEGORIES: dict[str, str] = {
    account: category for category, account in EXPENSE_ACCOUNTS.items()
}

# The accounts the profit and loss figures are read from: revenue and the six
# expense accounts, and nothing else (accounting decision 10).
PROFIT_ACCOUNTS: tuple[str, ...] = ("revenue", *EXPENSE_ACCOUNTS.values())


def _legs(
    debits: tuple[tuple[str, int], ...] = (),
    credits: tuple[tuple[str, int], ...] = (),
) -> list[dict]:
    """The lines of one entry, with every leg of zero cents dropped: a $0 bill
    or opening pair leaves nothing to write, and an event whose legs are all
    zero posts no entry at all."""
    lines = []
    for account, cents in debits:
        if cents:
            lines.append(
                {"account": account, "debit_cents": cents, "credit_cents": None}
            )
    for account, cents in credits:
        if cents:
            lines.append(
                {"account": account, "debit_cents": None, "credit_cents": cents}
            )
    return lines


def issue_lines(subtotal_cents: int, tax_cents: int, total_cents: int) -> list[dict]:
    """Issuing debits Receivable with the total and credits Revenue with the
    subtotal and Tax payable with the tax."""
    return _legs(
        debits=(("receivable", total_cents),),
        credits=(("revenue", subtotal_cents), ("tax_payable", tax_cents)),
    )


def payment_lines(amount_cents: int) -> list[dict]:
    """A payment debits Cash and credits Receivable."""
    return _legs(
        debits=(("cash", amount_cents),),
        credits=(("receivable", amount_cents),),
    )


def bill_lines(category: str, total_cents: int) -> list[dict]:
    """A bill debits its category's expense account with the total — tax
    included, since Accountable claims no tax back — and credits Payable."""
    try:
        account = EXPENSE_ACCOUNTS[category]
    except KeyError:
        raise ValueError(f"Unknown bill category {category!r}.") from None
    return _legs(debits=((account, total_cents),), credits=(("payable", total_cents),))


def paid_lines(total_cents: int) -> list[dict]:
    """Marking a bill paid debits Payable and credits Cash."""
    return _legs(debits=(("payable", total_cents),), credits=(("cash", total_cents),))


def opening_lines(amount_cents: int) -> list[dict]:
    """The opening balance debits Cash and credits Owner's equity; a negative
    amount swaps the legs so no line is ever negative."""
    if amount_cents > 0:
        return _legs(
            debits=(("cash", amount_cents),),
            credits=(("owners_equity", amount_cents),),
        )
    if amount_cents < 0:
        magnitude = -amount_cents
        return _legs(
            debits=(("owners_equity", magnitude),),
            credits=(("cash", magnitude),),
        )
    return []


def post(
    connection,
    *,
    entry_date: date,
    event: str,
    record_kind: str,
    record_id: int,
    lines: list[dict],
    user: str | None,
    reverses_entry_id: int | None = None,
) -> int | None:
    """Write one entry and its lines on this connection, or nothing at all.

    Legs of zero cents are dropped first, so an event with nothing left posts
    no entry; the rest must balance to the cent before anything is written.
    """
    legs = [
        line for line in lines if line.get("debit_cents") or line.get("credit_cents")
    ]
    if not legs:
        return None
    debits = sum(line.get("debit_cents") or 0 for line in legs)
    credits = sum(line.get("credit_cents") or 0 for line in legs)
    if debits != credits:
        raise ValueError(
            f"An entry must balance: {debits} debit against {credits} credit."
        )
    entry = connection.execute(
        db.journal_entries.insert().values(
            entry_date=entry_date,
            event=event,
            record_kind=record_kind,
            record_id=record_id,
            reverses_entry_id=reverses_entry_id,
            created_by=user,
        )
    )
    entry_id = db.inserted_id(entry)
    for line in legs:
        connection.execute(
            db.journal_lines.insert().values(
                entry_id=entry_id,
                account=line["account"],
                debit_cents=line.get("debit_cents") or None,
                credit_cents=line.get("credit_cents") or None,
            )
        )
    return entry_id


def reverse(connection, entry_id: int, *, event: str, user: str | None) -> int | None:
    """The mirror of a stored entry, dated the stored entry's own day.

    Debit becomes credit and credit becomes debit, the record and the person
    who posted it come across as they were, and ``reverses_entry_id`` names the
    entry this one cancels.
    """
    stored = (
        connection.execute(
            select(db.journal_entries).where(db.journal_entries.c.id == entry_id)
        )
        .mappings()
        .one_or_none()
    )
    if stored is None:
        raise ValueError(f"No journal entry {entry_id} to reverse.")
    mirrored = [
        {
            "account": line["account"],
            "debit_cents": line["credit_cents"],
            "credit_cents": line["debit_cents"],
        }
        for line in _lines_of(connection, entry_id)
    ]
    return post(
        connection,
        entry_date=stored["entry_date"],
        event=event,
        record_kind=stored["record_kind"],
        record_id=stored["record_id"],
        lines=mirrored,
        user=user,
        reverses_entry_id=entry_id,
    )


def standing_entry(connection, record_kind: str, record_id: int, events) -> int | None:
    """The entry that stands for the record and these events: neither a
    reversal itself nor one another entry has reversed.

    Every undo and every repost goes through this one lookup, so a change or an
    unpay can never cancel the wrong entry — after a change the record has a
    reversal and a replacement, and after an unpay a reversal and possibly a
    later re-pay. There is at most one by construction; the newest wins if the
    data ever says otherwise.
    """
    reversal = db.journal_entries.alias("reversal")
    not_reversed = ~exists(
        select(reversal.c.id).where(
            reversal.c.reverses_entry_id == db.journal_entries.c.id
        )
    )
    found = connection.execute(
        select(db.journal_entries.c.id)
        .where(
            db.journal_entries.c.record_kind == record_kind,
            db.journal_entries.c.record_id == record_id,
            db.journal_entries.c.event.in_(tuple(events)),
            db.journal_entries.c.reverses_entry_id.is_(None),
            not_reversed,
        )
        .order_by(db.journal_entries.c.id.desc())
    ).scalars()
    return found.first()


def checked_account(account: str) -> str:
    """The account's key, or the refusal a page shows for one it doesn't know."""
    if account not in NATURES:
        raise HTTPException(status_code=400, detail=f'Unknown account "{account}".')
    return account


def balance(connection, account: str, on: date) -> dict:
    """The account at the end of the day asked for: every entry dated on or
    before it, read in the account's own direction."""
    checked_account(account)
    debits, credits = _totals(connection, account, upper=on)
    return {
        "account": account,
        "on": on,
        "debit_cents": debits,
        "credit_cents": credits,
        "balance_cents": _balance(account, debits, credits),
    }


def month_totals(connection, account: str, start: date, end: date) -> list[dict]:
    """One row per calendar month the range touches: that month's own debits
    and credits, and the balance at its month's end counting every entry up to
    it — the entries before the range included."""
    checked_account(account)
    wanted = _month_starts(start, end)
    keys = [month_buckets.month_key(day) for day in wanted]
    rows = connection.execute(
        select(
            db.journal_entries.c.entry_date,
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        )
        .select_from(_lines_join())
        .where(
            db.journal_lines.c.account == account,
            db.journal_entries.c.entry_date <= month_buckets.month_end(wanted[-1]),
        )
        .group_by(db.journal_entries.c.entry_date)
    ).all()
    own = {key: [0, 0] for key in keys}
    before = [0, 0]
    for day, debits, credits in rows:
        totals = own.get(month_buckets.month_key(day))
        if totals is None:
            before[0] += int(debits)
            before[1] += int(credits)
        else:
            totals[0] += int(debits)
            totals[1] += int(credits)
    running = [before[0], before[1]]
    months = []
    for key, start_of_month in zip(keys, wanted):
        debits, credits = own[key]
        running[0] += debits
        running[1] += credits
        months.append(
            {
                "month": key,
                "debit_cents": debits,
                "credit_cents": credits,
                "balance_cents": _balance(account, running[0], running[1]),
            }
        )
    return months


def entries_in_range(connection, account: str, start: date, end: date) -> list[dict]:
    """The lines on the account in the range, ordered by date then entry, each
    carrying the event and the record behind it so a page can link out."""
    checked_account(account)
    rows = connection.execute(
        select(
            db.journal_entries.c.id.label("entry_id"),
            db.journal_entries.c.entry_date,
            db.journal_entries.c.event,
            db.journal_entries.c.record_kind,
            db.journal_entries.c.record_id,
            db.journal_entries.c.reverses_entry_id,
            db.journal_lines.c.debit_cents,
            db.journal_lines.c.credit_cents,
            db.journal_entries.c.created_by,
        )
        .select_from(_lines_join())
        .where(
            db.journal_lines.c.account == account,
            db.journal_entries.c.entry_date >= start,
            db.journal_entries.c.entry_date <= end,
        )
        .order_by(db.journal_entries.c.entry_date, db.journal_entries.c.id)
    ).mappings()
    return [dict(row) for row in rows]


def profit_and_loss(connection, start: date, end: date) -> dict:
    """The revenue, the expenses by category, the profit and the margin for
    every calendar month the range touches, and for the range as a whole.

    Every figure comes from the journal entries alone: revenue reads the
    Revenue account as credits less debits, each category its own expense
    account as debits less credits, so nothing is worked out again from the
    invoices and bills (accounting decision 10). The margin is in thousandths
    of a percent, and is null wherever there is no revenue to divide by.
    """
    figures = {
        month_buckets.month_key(day): _figures() for day in _month_starts(start, end)
    }
    for day, account, debits, credits in _profit_lines(connection, start, end):
        month = figures.get(month_buckets.month_key(day))
        if month is not None:
            _count(month, account, int(debits), int(credits))
    months = [_month_row(key, month) for key, month in figures.items()]
    return {"from": start, "to": end, "months": months, "totals": _totals_row(months)}


def _profit_lines(connection, start: date, end: date):
    """Every line on those accounts in the range, grouped to a day and an
    account: one query, and the only read the figures need."""
    return connection.execute(
        select(
            db.journal_entries.c.entry_date,
            db.journal_lines.c.account,
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        )
        .select_from(_lines_join())
        .where(
            db.journal_lines.c.account.in_(PROFIT_ACCOUNTS),
            db.journal_entries.c.entry_date >= start,
            db.journal_entries.c.entry_date <= end,
        )
        .group_by(db.journal_entries.c.entry_date, db.journal_lines.c.account)
    )


def _figures() -> dict:
    """Zero figures for one month, or for the range, ready to be counted into."""
    return {
        "revenue_cents": 0,
        "expenses": {category: 0 for category in EXPENSE_ACCOUNTS},
    }


def _count(figures: dict, account: str, debits: int, credits: int) -> None:
    """One day's lines on one account, read in the direction it moves its
    figure: revenue up with credits, an expense up with debits."""
    if account == "revenue":
        figures["revenue_cents"] += credits - debits
        return
    figures["expenses"][ACCOUNT_CATEGORIES[account]] += debits - credits


def _month_row(key: str, figures: dict) -> dict:
    return {"month": key, **_figures_row(figures)}


def _totals_row(months: list[dict]) -> dict:
    """The range as a whole: the months summed, then the margin on the sums."""
    totals = _figures()
    for month in months:
        totals["revenue_cents"] += month["revenue_cents"]
        for category, cents in month["expenses"].items():
            totals["expenses"][category] += cents
    return _figures_row(totals)


def _figures_row(figures: dict) -> dict:
    revenue = figures["revenue_cents"]
    expenses = sum(figures["expenses"].values())
    profit = revenue - expenses
    return {
        "revenue_cents": revenue,
        "expenses": figures["expenses"],
        "expenses_cents": expenses,
        "profit_cents": profit,
        "margin_thousandths": _margin(profit, revenue),
    }


def _margin(profit_cents: int, revenue_cents: int) -> int | None:
    """The margin in thousandths of a percent — 47_080 for 47.08% — and null
    when there is no revenue, so nothing ever divides by zero."""
    if revenue_cents == 0:
        return None
    return round(profit_cents * 100_000 / revenue_cents)


def _lines_join():
    return db.journal_lines.join(
        db.journal_entries, db.journal_lines.c.entry_id == db.journal_entries.c.id
    )


def _lines_of(connection, entry_id: int) -> list[dict]:
    rows = connection.execute(
        select(db.journal_lines).where(db.journal_lines.c.entry_id == entry_id)
    ).mappings()
    return [dict(row) for row in rows]


def _totals(connection, account: str, upper: date | None = None) -> tuple[int, int]:
    """Every debit and credit on the account, optionally only up to a day."""
    stmt = select(
        func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
        func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
    ).select_from(_lines_join())
    stmt = stmt.where(db.journal_lines.c.account == account)
    if upper is not None:
        stmt = stmt.where(db.journal_entries.c.entry_date <= upper)
    debits, credits = connection.execute(stmt).one()
    return int(debits), int(credits)


def _balance(account: str, debits: int, credits: int) -> int:
    """The account's balance read in its own direction."""
    if NATURES[account] == DEBIT:
        return debits - credits
    return credits - debits


def _month_starts(start: date, end: date) -> list[date]:
    """The first day of each calendar month the range touches, oldest first."""
    first = start.year * 12 + start.month - 1
    last = end.year * 12 + end.month - 1
    return [date(index // 12, index % 12 + 1, 1) for index in range(first, last + 1)]
