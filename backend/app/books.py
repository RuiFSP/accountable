"""The double-entry books: the fixed chart, how each event posts, how an undo
reverses, and the six reads the accounting routes serve.

An entry lands in the same transaction as the record it comes from, so neither
exists without the other. Entries are never updated or deleted: an undo mirrors
the legs of the entry it cancels, dated the day that entry carries rather than
the clock's, and names it in ``reverses_entry_id``.
"""

from __future__ import annotations

from datetime import date
from typing import TypedDict

from fastapi import HTTPException
from sqlalchemy import String, and_, case, exists, func, literal, or_, select

from app import db, invoice_state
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


def entries_read(
    connection,
    *,
    account: str | None = None,
    record_kind: str | None = None,
    record_id: int | None = None,
    start: date | None = None,
    end: date | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
    order: str = "new",
) -> tuple[list[dict], bool]:
    """One page of whole entries, oldest last when the caller asks for the
    oldest, each entry carrying every line it holds.

    The description, document number, record label and path are built from the
    source record in SQL — the same rows the search and the page are taken
    from, so a search never sees only the page in hand. Asked with an account,
    each of its lines carries a running balance counted over every entry dated
    on or before it, the balance route's own arithmetic, so the page's last
    line is that account's balance in the books whatever else was filtered.
    """
    page = _entries_page(
        account=account,
        record_kind=record_kind,
        record_id=record_id,
        start=start,
        end=end,
        q=q,
        order=order,
        limit=limit,
        offset=offset,
    )
    running = _running_totals(account) if account is not None else None
    rows = connection.execute(_page_lines(page, running, order)).mappings().all()
    entries = _grouped(rows, account)
    # The page asked for one more entry than it returns, so has_more is read
    # from what came back rather than guessed.
    has_more = len(entries) > limit
    return entries[:limit], has_more


# What each entry's reply says, in the order the page's rows arrive.
ENTRY_FIELDS: tuple[str, ...] = (
    "entry_id",
    "entry_date",
    "event",
    "record_kind",
    "record_id",
    "reverses_entry_id",
    "reversed_by",
    "created_by",
    "description",
    "document_number",
    "record_label",
    "record_path",
)

# The four records an entry can come from, and the only kinds a request may
# ask for.
RECORD_KINDS: tuple[str, ...] = ("invoice", "payment", "bill", "settings")

# What the settings' own entry stands for: it has neither a number nor a
# counterparty, and it is always the opening balance.
OPENING_DESCRIPTION = "Opening balance"


def _entries_page(
    *,
    account: str | None,
    record_kind: str | None,
    record_id: int | None,
    start: date | None,
    end: date | None,
    q: str | None,
    order: str,
    limit: int,
    offset: int,
):
    """The entries this request asks for, one more than the page, with the
    record's description, number, label and path read from the record."""
    entries = db.journal_entries
    sources = _sources()
    description = _description(sources)
    number = _document_number(sources)
    stmt = select(
        entries.c.id.label("entry_id"),
        entries.c.entry_date,
        entries.c.event,
        entries.c.record_kind,
        entries.c.record_id,
        entries.c.reverses_entry_id,
        entries.c.created_by,
        _reversed_by(entries).label("reversed_by"),
        description.label("description"),
        number.label("document_number"),
        _record_label(sources).label("record_label"),
        _record_path(sources).label("record_path"),
    )
    stmt = _join_sources(stmt, sources)
    if account is not None:
        stmt = stmt.where(_touches(entries, account))
    if record_kind is not None:
        stmt = stmt.where(
            entries.c.record_kind == record_kind,
            entries.c.record_id == record_id,
        )
    if start is not None:
        stmt = stmt.where(entries.c.entry_date >= start)
    if end is not None:
        stmt = stmt.where(entries.c.entry_date <= end)
    search = q.strip() if q else ""
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(description.ilike(pattern) | number.ilike(pattern))
    stmt = stmt.order_by(*_date_then_id(entries, order))
    return stmt.limit(limit + 1).offset(offset).subquery("entries_page")


def _sources() -> dict:
    """The four tables an entry can come from, left-joined to it; a payment's
    invoice comes across too, since that is where its link goes."""
    return {
        "invoice": db.invoices.alias("entry_invoice"),
        "payment": db.payments.alias("entry_payment"),
        "payment_invoice": db.invoices.alias("entry_payment_invoice"),
        "bill": db.bills.alias("entry_bill"),
        "organization": db.organizations.alias("entry_organization"),
    }


def _join_sources(stmt, sources: dict):
    """Join the record behind the entry, and the organization it names."""
    entries = db.journal_entries
    kind = entries.c.record_kind
    from_id = entries.c.record_id
    return (
        stmt.join(
            sources["invoice"],
            and_(kind == "invoice", from_id == sources["invoice"].c.id),
            isouter=True,
        )
        .join(
            sources["payment"],
            and_(kind == "payment", from_id == sources["payment"].c.id),
            isouter=True,
        )
        .join(
            sources["payment_invoice"],
            sources["payment"].c.invoice_id == sources["payment_invoice"].c.id,
            isouter=True,
        )
        .join(
            sources["bill"],
            and_(kind == "bill", from_id == sources["bill"].c.id),
            isouter=True,
        )
        .join(
            sources["organization"],
            or_(
                sources["invoice"].c.organization_id == sources["organization"].c.id,
                sources["bill"].c.organization_id == sources["organization"].c.id,
                sources["payment_invoice"].c.organization_id
                == sources["organization"].c.id,
            ),
            isouter=True,
        )
    )


def _touches(entries, account: str):
    """An entry with at least one line on the account: whole entries only, so
    the entry's two totals stay equal under the account filter."""
    lines = db.journal_lines
    return exists(
        select(lines.c.id).where(
            lines.c.entry_id == entries.c.id,
            lines.c.account == account,
        )
    )


def _reversed_by(entries):
    """The entry that cancels this one, when something has."""
    reversals = db.journal_entries.alias("entry_reversal")
    return (
        select(func.min(reversals.c.id))
        .where(reversals.c.reverses_entry_id == entries.c.id)
        .scalar_subquery()
    )


def _sentence(*parts) -> str:
    """The parts joined with " · ", as every description is written."""
    text = parts[0]
    for part in parts[1:]:
        text = text + literal(" · ") + part
    return text


def _description(sources: dict):
    """What the entry stands for, read from the record when the request comes
    in: the number against the counterparty's name, a payment's reference
    against the invoice it paid, and the opening balance for the settings."""
    kind = db.journal_entries.c.record_kind
    organization = sources["organization"].c.name
    payment = sources["payment"].c
    paid_against = _sentence(sources["payment_invoice"].c.number, organization)
    return case(
        (kind == "invoice", _sentence(sources["invoice"].c.number, organization)),
        (kind == "bill", _sentence(sources["bill"].c.bill_number, organization)),
        (
            kind == "payment",
            case(
                (payment.reference.is_(None), paid_against),
                else_=_sentence(
                    payment.reference,
                    sources["payment_invoice"].c.number,
                    organization,
                ),
            ),
        ),
        else_=literal(OPENING_DESCRIPTION),
    )


def _document_number(sources: dict):
    """The number the search matches: the invoice's, the bill's or the
    payment's reference. The settings' entry has none."""
    kind = db.journal_entries.c.record_kind
    return case(
        (kind == "invoice", sources["invoice"].c.number),
        (kind == "payment", sources["payment"].c.reference),
        (kind == "bill", sources["bill"].c.bill_number),
        else_=None,
    )


def _record_label(sources: dict):
    """How a reply names the record: the invoice's and the bill's numbers, a
    payment named against the invoice it paid, and the settings themselves."""
    kind = db.journal_entries.c.record_kind
    return case(
        (kind == "invoice", sources["invoice"].c.number),
        (
            kind == "payment",
            literal("Payment on ") + sources["payment_invoice"].c.number,
        ),
        (kind == "bill", sources["bill"].c.bill_number),
        (kind == "settings", literal("Settings")),
        else_=None,
    )


def _record_path(sources: dict):
    """Where the record lives, so the Journal, the panel and the ledger all
    link to the same places: a payment goes to the invoice it paid."""
    kind = db.journal_entries.c.record_kind
    invoice = literal("/money/invoices/") + sources["invoice"].c.id.cast(String)
    paid = literal("/money/invoices/") + sources["payment_invoice"].c.id.cast(String)
    bill = literal("/money/bills/") + sources["bill"].c.id.cast(String)
    return case(
        (kind == "invoice", invoice),
        (kind == "payment", paid),
        (kind == "bill", bill),
        (kind == "settings", literal("/settings")),
        else_=None,
    )


def _date_then_id(entries, order: str):
    """Date then entry id, in the direction the page reads."""
    if order == "old":
        return (entries.c.entry_date.asc(), entries.c.id.asc())
    return (entries.c.entry_date.desc(), entries.c.id.desc())


def _page_lines(page, running, order: str):
    """The page's entries with their lines, in the page's own order, each line
    beside the running balance of the account asked for."""
    lines = db.journal_lines
    stmt = select(
        page.c.entry_id,
        page.c.entry_date,
        page.c.event,
        page.c.record_kind,
        page.c.record_id,
        page.c.reverses_entry_id,
        page.c.reversed_by,
        page.c.created_by,
        page.c.description,
        page.c.document_number,
        page.c.record_label,
        page.c.record_path,
        lines.c.account,
        lines.c.debit_cents,
        lines.c.credit_cents,
    ).select_from(page)
    stmt = stmt.join(lines, lines.c.entry_id == page.c.entry_id)
    if running is not None:
        stmt = stmt.add_columns(running.c.run_debits, running.c.run_credits).join(
            running, running.c.line_id == lines.c.id, isouter=True
        )
    if order == "old":
        return stmt.order_by(
            page.c.entry_date.asc(),
            page.c.entry_id.asc(),
            lines.c.id.asc(),
        )
    return stmt.order_by(
        page.c.entry_date.desc(),
        page.c.entry_id.desc(),
        lines.c.id.asc(),
    )


def _running_totals(account: str):
    """Every line on the account with the debits and the credits summed over
    the lines before it, in date, entry and line order — the balance route's
    arithmetic, worked out once for the whole account rather than per line."""
    entries, lines = db.journal_entries, db.journal_lines
    within = [entries.c.entry_date, entries.c.id, lines.c.id]
    debits = func.coalesce(func.sum(lines.c.debit_cents).over(order_by=within), 0)
    credits = func.coalesce(func.sum(lines.c.credit_cents).over(order_by=within), 0)
    return (
        select(
            lines.c.id.label("line_id"),
            debits.label("run_debits"),
            credits.label("run_credits"),
        )
        .select_from(lines.join(entries, lines.c.entry_id == entries.c.id))
        .where(lines.c.account == account)
        .cte("account_running")
    )


def _grouped(rows, account: str | None) -> list[dict]:
    """The page's line rows as whole entries, in the order they arrived, with
    each entry's two totals worked out from its own lines."""
    entries: list[dict] = []
    for row in rows:
        if not entries or entries[-1]["entry_id"] != row["entry_id"]:
            entry = {field: row[field] for field in ENTRY_FIELDS}
            entry["lines"] = []
            entries.append(entry)
        entries[-1]["lines"].append(
            {
                "account": row["account"],
                "debit_cents": row["debit_cents"],
                "credit_cents": row["credit_cents"],
                "running_balance_cents": _running_balance(row, account),
            }
        )
    for entry in entries:
        entry["debit_total_cents"] = sum(
            line["debit_cents"] or 0 for line in entry["lines"]
        )
        entry["credit_total_cents"] = sum(
            line["credit_cents"] or 0 for line in entry["lines"]
        )
    return entries


def _running_balance(row, account: str | None) -> int | None:
    """The account's balance at this line, read in its own direction; nothing
    for a line on another account, or when no account was asked for."""
    if account is None or row["run_debits"] is None:
        return None
    return _balance(account, int(row["run_debits"]), int(row["run_credits"]))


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


# What the balance sheet carries on each side: the two accounts the business
# owns, the three it owes the outside world, and profit — the one entry in the
# right-hand column that is not an account (accounting decision 26).
LEFT_ACCOUNTS: tuple[str, ...] = ("cash", "receivable")
RIGHT_ACCOUNTS: tuple[str, ...] = ("payable", "tax_payable", "owners_equity")
PROFIT = "profit"


class _SheetRow(TypedDict):
    """One figure as the reply carries it: the account's key — or "profit" —
    and what it holds in its own direction."""

    account: str
    balance_cents: int


def balance_sheet(connection, day: date) -> dict:
    """What the business owns against what it owes at the end of the day asked
    for, with the profit made so far (accounting decisions 25 and 26).

    One grouped read over all twelve accounts' lines dated on or before the
    day gives every account its balance in its own direction; the five the
    sheet carries take theirs from it, and profit is Revenue's balance less
    the six expense accounts' balances, since the books are never closed.
    Because every entry balances, the twelve signed balances sum to zero, so
    the two sides are equal by construction — and the reply carries their
    difference all the same, so the page can say plainly when it is not zero.
    """
    balances = _sheet_balances(connection, day)
    left = [_sheet_row(account, balances) for account in LEFT_ACCOUNTS]
    right: list[_SheetRow] = [
        *(_sheet_row(account, balances) for account in RIGHT_ACCOUNTS),
        {"account": PROFIT, "balance_cents": _profit_to_date(balances)},
    ]
    left_total = sum(row["balance_cents"] for row in left)
    right_total = sum(row["balance_cents"] for row in right)
    return {
        "day": day,
        "left": left,
        "right": right,
        "left_total_cents": left_total,
        "right_total_cents": right_total,
        "difference_cents": left_total - right_total,
    }


def _sheet_balances(connection, day: date) -> dict[str, int]:
    """Every account's balance at the end of the day, from one grouped read
    over its lines: an account the books have never touched balances zero."""
    totals = {account: (0, 0) for account in NATURES}
    rows = connection.execute(
        select(
            db.journal_lines.c.account,
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        )
        .select_from(_lines_join())
        .where(db.journal_entries.c.entry_date <= day)
        .group_by(db.journal_lines.c.account)
    ).all()
    for account, debits, credits in rows:
        totals[account] = (int(debits), int(credits))
    return {
        account: _balance(account, debits, credits)
        for account, (debits, credits) in totals.items()
    }


def _sheet_row(account: str, balances: dict[str, int]) -> _SheetRow:
    """One figure as the reply carries it: the account's key and what it
    holds in its own direction."""
    return {"account": account, "balance_cents": balances[account]}


def _profit_to_date(balances: dict[str, int]) -> int:
    """Revenue's balance less the six expense accounts' balances: every cent
    of one against every cent of the other, since the books are never closed."""
    return balances["revenue"] - sum(
        balances[account] for account in EXPENSE_ACCOUNTS.values()
    )


def aged_balances(connection, account: str, on: date) -> dict:
    """The organizations with money outstanding on this account at the end of
    the day asked for, each in the five buckets, with the documents behind it
    (accounting decisions 22 and 23).

    Only the books' own lines are read: every line on the account dated on or
    before the day, grouped by the record it came from — an invoice directly,
    a payment through the invoice it paid, a bill by its id — with the
    record's due date, number and organization joined in the same pass. A
    group netting to zero drops out before the record is joined, so drafts,
    voids, records already settled by that day, deleted payments and deleted
    bills are all gone before a bucket is counted, and what is left adds up
    to the account's balance that day by construction rather than by check.
    """
    checked_account(account)
    rows = _aged_rows(_aged_groups(connection, account, on), on)
    return {
        "account": account,
        "on": on,
        "rows": rows,
        "totals": _aged_totals(rows),
    }


def _aged_groups(connection, account: str, on: date) -> list[dict]:
    """One grouped read over the account's lines: each record behind them with
    its number, due date and organization, and what is still owed on it in
    the account's own direction."""
    entries, lines = db.journal_entries, db.journal_lines
    # A payment's entry names the payment, but its money sits against the
    # invoice it paid: follow the payment to that invoice while the row is
    # there, and fall back to the payment's own key once it is gone, where
    # its original and its reversal always arrive as a pair and net to zero.
    kind = case(
        (entries.c.record_kind == "invoice", literal("invoice")),
        (
            entries.c.record_kind == "payment",
            case(
                (db.payments.c.id.is_not(None), literal("invoice")),
                else_=literal("payment"),
            ),
        ),
        else_=entries.c.record_kind,
    )
    document_id = case(
        (entries.c.record_kind == "invoice", entries.c.record_id),
        (
            entries.c.record_kind == "payment",
            case(
                (db.payments.c.id.is_not(None), db.payments.c.invoice_id),
                else_=entries.c.record_id,
            ),
        ),
        else_=entries.c.record_id,
    )
    debits = func.coalesce(func.sum(lines.c.debit_cents), 0)
    credits = func.coalesce(func.sum(lines.c.credit_cents), 0)
    stmt = (
        select(
            kind.label("kind"),
            document_id.label("document_id"),
            db.invoices.c.number.label("invoice_number"),
            db.invoices.c.due_date.label("invoice_due_date"),
            db.bills.c.bill_number.label("bill_number"),
            db.bills.c.due_date.label("bill_due_date"),
            db.organizations.c.id.label("organization_id"),
            db.organizations.c.name.label("organization"),
            debits.label("debits"),
            credits.label("credits"),
        )
        .select_from(
            lines.join(entries, lines.c.entry_id == entries.c.id)
            .join(
                db.payments,
                and_(
                    entries.c.record_kind == "payment",
                    db.payments.c.id == entries.c.record_id,
                ),
                isouter=True,
            )
            .join(
                db.invoices,
                and_(kind == "invoice", document_id == db.invoices.c.id),
                isouter=True,
            )
            .join(
                db.bills,
                and_(kind == "bill", document_id == db.bills.c.id),
                isouter=True,
            )
            .join(
                db.organizations,
                or_(
                    db.invoices.c.organization_id == db.organizations.c.id,
                    db.bills.c.organization_id == db.organizations.c.id,
                ),
                isouter=True,
            )
        )
        .where(lines.c.account == account, entries.c.entry_date <= on)
        .group_by(
            kind,
            document_id,
            db.invoices.c.number,
            db.invoices.c.due_date,
            db.bills.c.bill_number,
            db.bills.c.due_date,
            db.organizations.c.id,
            db.organizations.c.name,
        )
        .having(debits != credits)
    )
    groups = []
    for row in connection.execute(stmt).mappings().all():
        invoice = row["kind"] == "invoice"
        groups.append(
            {
                "kind": row["kind"],
                "id": row["document_id"],
                "number": row["invoice_number"] if invoice else row["bill_number"],
                "due_date": (
                    row["invoice_due_date"] if invoice else row["bill_due_date"]
                ),
                "organization_id": row["organization_id"],
                "organization": row["organization"],
                "balance_cents": _balance(
                    account, int(row["debits"]), int(row["credits"])
                ),
            }
        )
    return groups


def _aged_rows(groups: list[dict], on: date) -> list[dict]:
    """The groups rolled up per organization, in the reply's order: the most
    days past due first, then the total descending, then the name."""
    rolled: dict[int, dict] = {}
    for group in groups:
        row = rolled.setdefault(group["organization_id"], _aged_row(group, on))
        bucket = _aged_bucket(group["due_date"], on)
        row["buckets"][bucket] += group["balance_cents"]
        row["total_cents"] += group["balance_cents"]
        row["days"] = max(row["days"], _days_overdue(group["due_date"], on))
        row["documents"].append(group)
    ordered = sorted(
        rolled.values(),
        key=lambda row: (
            -row["days"],
            -row["total_cents"],
            row["organization"],
            row["organization_id"],
        ),
    )
    return [_aged_row_reply(row, on) for row in ordered]


def _aged_row(group: dict, on: date) -> dict:
    """An organization's row as it is built: every bucket starts at zero and
    the clock starts at its first document, so money due soonest ranks first
    among an organization's not-yet-due money."""
    return {
        "organization": group["organization"],
        "organization_id": group["organization_id"],
        "buckets": {bucket: 0 for bucket in invoice_state.AGING_BUCKETS},
        "total_cents": 0,
        "days": _days_overdue(group["due_date"], on),
        "documents": [],
    }


def _aged_row_reply(row: dict, on: date) -> dict:
    """One organization as the reply carries it: its id — so two
    organizations sharing a name stay two rows apart — its five buckets in
    order, its total, and its open documents oldest first."""
    return {
        "organization_id": row["organization_id"],
        "organization": row["organization"],
        "buckets": [
            {"bucket": bucket, "cents": row["buckets"][bucket]}
            for bucket in invoice_state.AGING_BUCKETS
        ],
        "total_cents": row["total_cents"],
        "documents": [
            _aged_document(group, on)
            for group in sorted(
                row["documents"],
                key=lambda group: (
                    -_days_overdue(group["due_date"], on),
                    group["number"],
                ),
            )
        ],
    }


def _aged_document(group: dict, on: date) -> dict:
    """One open record behind a row: its number, its due date, how late it is,
    what is still owed on it and where its page lives."""
    days = _days_overdue(group["due_date"], on)
    return {
        "kind": group["kind"],
        "id": group["id"],
        "number": group["number"],
        "due_date": group["due_date"].isoformat() if group["due_date"] else None,
        # Not yet due and undated are the same thing to the reader.
        "days_past_due": days if days > 0 else None,
        "balance_cents": group["balance_cents"],
        "path": (
            f"/money/invoices/{group['id']}"
            if group["kind"] == "invoice"
            else f"/money/bills/{group['id']}"
        ),
    }


def _aged_totals(rows: list[dict]) -> dict:
    """The five bucket totals across the list and the grand total at its foot,
    worked out from the buckets so the strip always adds up to the foot."""
    cents = {bucket: 0 for bucket in invoice_state.AGING_BUCKETS}
    for row in rows:
        for part in row["buckets"]:
            cents[part["bucket"]] += part["cents"]
    return {
        "buckets": [
            {"bucket": bucket, "cents": cents[bucket]}
            for bucket in invoice_state.AGING_BUCKETS
        ],
        "total_cents": sum(cents.values()),
    }


def _aged_bucket(due_date: date | None, on: date) -> str:
    """The dashboard's own bucket rule, with an item of no due date — and so
    of no lateness — not yet due."""
    if due_date is None:
        return invoice_state.NOT_YET_DUE
    return invoice_state.aging_bucket(due_date, on)


def _days_overdue(due_date: date | None, on: date) -> int:
    """How many days past due the day is: negative while the record is not yet
    due — so the item due soonest ranks first among that money — and zero
    where there is no due date to count from."""
    if due_date is None:
        return 0
    return (on - due_date).days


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
