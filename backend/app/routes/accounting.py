"""The books' figures for the reports: any account's balance on a given date,
its totals month by month, the entries behind any figure, and the profit and
loss figures for a range.

The routes only read — nothing posts, changes or deletes an entry by hand —
and every entry they return carries the record's kind and id, so a figure can
link to its invoice, payment or bill (accounting decision 10).
"""

from datetime import date

from fastapi import APIRouter, HTTPException, Query

from app import books, db
from app import months as month_buckets

router = APIRouter(prefix="/api/accounting", tags=["accounting"])

RANGE_MESSAGE = "The from date must be on or before the to date."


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
    account: str,
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
) -> dict:
    """The lines on the account in the range, ordered by date then entry."""
    start, end = _range(from_, to)
    with db.get_engine().connect() as connection:
        rows = books.entries_in_range(connection, account, start, end)
    return {"account": account, "from": start, "to": end, "entries": rows}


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
