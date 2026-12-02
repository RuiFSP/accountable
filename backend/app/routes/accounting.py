"""The books' figures for the Journal, the ledgers, the panels and the
reports: any account's balance on a given date, its totals month by month,
the entries behind any figure — whole, newest first, with the record behind
each one read from the record when the request comes in — the profit and
loss figures for a range, the aged balances on a day for either side, and
the balance sheet on a day.

The routes only read — nothing posts, changes or deletes an entry by hand —
and every entry they return carries the record's kind and id, so a figure can
link to its invoice, payment or bill (accounting decision 10).
"""

from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app import books, db
from app import months as month_buckets

router = APIRouter(prefix="/api/accounting", tags=["accounting"])

RANGE_MESSAGE = "The from date must be on or before the to date."
KIND_AND_ID_MESSAGE = "Give a record's kind and id together, or not at all."
# One page is fifty entries; a page may not be asked for more than this, so a
# request can never read the whole books at once.
PAGE = 50
MAX_PAGE = 200

Order = Literal["new", "old"]
# Which side of the aged balances a reader is on, and the account it reads.
Side = Literal["customers", "suppliers"]
SIDE_ACCOUNTS: dict[str, str] = {"customers": "receivable", "suppliers": "payable"}


def _range(start: date | None, end: date | None) -> tuple[date, date]:
    """The last twelve months when no range is asked for, and the refusal when
    the range runs backwards."""
    today = date.today()
    start = start or month_buckets.last_month_starts(today)[0]
    end = end or month_buckets.month_end(today)
    if start > end:
        raise HTTPException(status_code=400, detail=RANGE_MESSAGE)
    return start, end


@router.get("/balance")
def account_balance(account: str, on: date | None = None) -> dict:
    """The account at the end of the day asked for, defaulting to today."""
    with db.get_engine().connect() as connection:
        return books.balance(connection, account, on or date.today())


@router.get("/months")
def account_months(
    account: str,
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
) -> dict:
    """Each calendar month in the range with its own totals and the balance at
    its month's end, defaulting to the last twelve months."""
    start, end = _range(from_, to)
    with db.get_engine().connect() as connection:
        rows = books.month_totals(connection, account, start, end)
    return {"account": account, "from": start, "to": end, "months": rows}


@router.get("/entries")
def account_entries(
    account: str | None = None,
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    q: str | None = None,
    record_kind: str | None = None,
    record_id: int | None = None,
    limit: int = Query(default=PAGE, ge=1, le=MAX_PAGE),
    offset: int = Query(default=0, ge=0),
    order: Order = "new",
) -> dict:
    """One page of whole entries, newest first unless the oldest are asked
    for, each with its lines and its two equal totals.

    Every filter is optional: without one, this is every entry. An account
    selects the entries that touch it, a record exactly the entries it made,
    and the dates the entries dated in the range; the search matches the
    description or the document number, both read from the record.
    """
    if (record_kind is None) != (record_id is None):
        raise HTTPException(status_code=400, detail=KIND_AND_ID_MESSAGE)
    if record_kind is not None and record_kind not in books.RECORD_KINDS:
        raise HTTPException(
            status_code=400, detail=f'Unknown record kind "{record_kind}".'
        )
    if account is not None:
        books.checked_account(account)
    if from_ is not None and to is not None and from_ > to:
        raise HTTPException(status_code=400, detail=RANGE_MESSAGE)
    with db.get_engine().connect() as connection:
        entries, has_more = books.entries_read(
            connection,
            account=account,
            record_kind=record_kind,
            record_id=record_id,
            start=from_,
            end=to,
            q=q,
            limit=limit,
            offset=offset,
            order=order,
        )
    return {"entries": entries, "has_more": has_more}


@router.get("/profit-and-loss")
def account_profit_and_loss(
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
) -> dict:
    """The revenue, expenses by category, profit and margin for each month in
    the range and for the range as a whole, defaulting to the last twelve."""
    start, end = _range(from_, to)
    with db.get_engine().connect() as connection:
        return books.profit_and_loss(connection, start, end)


@router.get("/aged-balances")
def account_aged_balances(side: Side = "customers", day: date | None = None) -> dict:
    """The organizations with money outstanding on the day asked for, each in
    its five buckets with the documents behind it, defaulting to today.

    What customers owe is Receivable and what the business owes suppliers is
    Payable on that day, worked out from the journal lines alone, so the
    figures equal the books by construction (accounting decision 23).

    A day later than today is read as today rather than refused, and the
    reply's day is the day actually read: the reader's local day can run ahead
    of this server's clock, so their "today" would otherwise be refused every
    day between their midnight and this machine's (accounting decision 22).
    """
    today = date.today()
    chosen = min(day or today, today)
    with db.get_engine().connect() as connection:
        figures = books.aged_balances(connection, SIDE_ACCOUNTS[side], chosen)
    return {
        "side": side,
        "day": chosen,
        "rows": figures["rows"],
        "totals": figures["totals"],
    }


@router.get("/balance-sheet")
def account_balance_sheet(day: date | None = None) -> dict:
    """What the business owns against what it owes on the day asked for,
    defaulting to today.

    The two sides, the profit to date and their difference come from one read
    of the journal lines dated on or before the day, so they agree while every
    entry balances (accounting decision 26).

    A day later than today is read as today rather than refused, and the
    reply's day is the day actually read: the reader's local day can run ahead
    of this server's clock, so their "today" would otherwise be read as a day
    the books have not reached (accounting decision 22's rule).
    """
    today = date.today()
    chosen = min(day or today, today)
    with db.get_engine().connect() as connection:
        return books.balance_sheet(connection, chosen)
