"""Bills: the money the business owes a supplier, as the supplier billed it.

Status is derived from the dates and never stored: paid when the paid date is
set, overdue when unpaid and the due date is before today, else unpaid — due
today is unpaid. The total is the backend's sum of the amount and the tax,
and the same supplier can't have two bills with the same number, compared
ignoring case in Python so SQLite and Postgres answer the same.
"""

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, select

from app import auth, books, db
from app.holds import Hold
from app.records import read_or_404, require_exists, stamp_created, stamp_updated

router = APIRouter(prefix="/api/bills", tags=["bills"])

HOLDS: tuple[Hold, ...] = (Hold(db.bills.c.organization_id, "bill"),)

Category = Literal["Software", "Contractors", "Travel", "Office", "Marketing", "Other"]
CATEGORIES: tuple[str, ...] = (
    "Software",
    "Contractors",
    "Travel",
    "Office",
    "Marketing",
    "Other",
)
BillStatus = Literal["unpaid", "overdue", "paid"]
SortField = Literal[
    "id",
    "organization_name",
    "bill_number",
    "bill_date",
    "due_date",
    "category",
    "total_cents",
    "paid_date",
]
SortOrder = Literal["asc", "desc"]

# The Integer column's own range: each part and their sum must fit it, so
# every amount accepted here stores the same on SQLite and Postgres.
MAX_CENTS = 2_147_483_647
DUE_AFTER_DAYS = 30


class BillIn(BaseModel):
    # No total and no paid date: the total is the backend's sum and the paid
    # and unpaid actions own the paid date. A payload that smuggles either is
    # ignored.
    organization_id: int
    bill_number: str
    bill_date: date
    due_date: date | None = None
    category: Category
    amount_cents: int = Field(ge=0, le=MAX_CENTS)
    tax_cents: int = Field(ge=0, le=MAX_CENTS)
    notes: str | None = None


class PaidIn(BaseModel):
    day: date | None = None


def bill_status(bill, today: date | None = None) -> BillStatus:
    """The one derivation of a bill's status, shared with the dashboard."""
    today = today or date.today()
    if bill["paid_date"] is not None:
        return "paid"
    if bill["due_date"] < today:
        return "overdue"
    return "unpaid"


def _row(connection, bill_id: int) -> dict:
    """One bill the way every reply sends it: the supplier's name and status."""
    bill = read_or_404(connection, db.bills, bill_id, "Bill")
    supplier = connection.execute(
        select(db.organizations.c.name).where(
            db.organizations.c.id == bill["organization_id"]
        )
    ).scalar_one()
    bill["organization_name"] = supplier
    bill["status"] = bill_status(bill)
    return bill


def _locked_bill(connection, bill_id: int) -> dict:
    """The bill, after taking its row for this transaction.

    The no-op update is the lock on both databases, the way `_locked_invoice`
    locks an invoice: it begins SQLite's write transaction and holds the row on
    Postgres until this transaction ends, so the state read after it cannot
    move under another request. Every posting decision is made from this read —
    whether the bill is paid, what it comes to, whether anything changed — so
    two overlapping writes take turns and the second sees the first's committed
    state instead of deciding from a row that has already moved.
    """
    locked = connection.execute(
        db.bills.update()
        .where(db.bills.c.id == bill_id)
        .values(updated_by=db.bills.c.updated_by)
    )
    if locked.rowcount == 0:
        raise HTTPException(status_code=404, detail="Bill not found")
    return read_or_404(connection, db.bills, bill_id, "Bill")


def _number(
    connection,
    organization_id: int,
    bill_number: str,
    exclude_id: int | None = None,
) -> str:
    """The trimmed bill number, or the refusal when it is blank or already
    one of this supplier's numbers.

    The comparison happens here, not in SQL, so SQLite and Postgres agree.
    """
    cleaned = bill_number.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Bill number is required.")
    stmt = select(db.bills.c.id, db.bills.c.bill_number).where(
        db.bills.c.organization_id == organization_id
    )
    if exclude_id is not None:
        stmt = stmt.where(db.bills.c.id != exclude_id)
    for row in connection.execute(stmt):
        if row.bill_number.casefold() == cleaned.casefold():
            raise HTTPException(
                status_code=400,
                detail=f'A bill numbered "{row.bill_number}" already exists for this supplier.',
            )
    return cleaned


def _total(amount_cents: int, tax_cents: int) -> int:
    """The backend's sum, refused when it is past the integer column."""
    if amount_cents + tax_cents > MAX_CENTS:
        raise HTTPException(
            status_code=400,
            detail="The total is larger than a bill can hold.",
        )
    return amount_cents + tax_cents


def _due_date(bill_date: date, due_date: date | None) -> date:
    return due_date if due_date is not None else bill_date + timedelta(DUE_AFTER_DAYS)


def _base_stmt():
    return select(
        db.bills, db.organizations.c.name.label("organization_name")
    ).select_from(
        db.bills.join(
            db.organizations,
            db.bills.c.organization_id == db.organizations.c.id,
        )
    )


def _cancel(connection, bill_id: int, events, event: str, user: str) -> None:
    """Reverse the entry that stands for these events, when the bill has one."""
    posted = books.standing_entry(connection, "bill", bill_id, events)
    if posted is not None:
        books.reverse(connection, posted, event=event, user=user)


def _repost(
    connection,
    bill_id: int,
    events,
    *,
    entry_date: date,
    lines: list[dict],
    user: str,
    post_event: str = "change_bill",
) -> None:
    """Cancel the entry that stands for these events and post its replacement.

    The reversal goes first so id order agrees with time, and the replacement
    keeps the event that stands for it — a moved cash entry still stands as a
    pay — except that the caller names another.
    """
    _cancel(connection, bill_id, events, "change_bill", user)
    books.post(
        connection,
        entry_date=entry_date,
        event=post_event,
        record_kind="bill",
        record_id=bill_id,
        lines=lines,
        user=user,
    )


@router.get("")
def list_bills(
    q: str | None = None,
    status: BillStatus | None = None,
    organization_id: int | None = None,
    sort: SortField = "id",
    order: SortOrder = "asc",
) -> list[dict]:
    stmt = _base_stmt()
    if q:
        pattern = f"%{q}%"
        # ilike, not like: SQLite's LIKE ignores case but Postgres's does not.
        stmt = stmt.where(
            or_(
                db.organizations.c.name.ilike(pattern),
                db.bills.c.bill_number.ilike(pattern),
            )
        )
    if organization_id is not None:
        stmt = stmt.where(db.bills.c.organization_id == organization_id)
    if sort == "organization_name":
        order_column = db.organizations.c.name
    else:
        order_column = db.bills.c[sort]
    stmt = stmt.order_by(
        order_column.desc() if order == "desc" else order_column.asc(), db.bills.c.id
    )
    with db.get_engine().connect() as connection:
        rows = [dict(row) for row in connection.execute(stmt).mappings().all()]
    for row in rows:
        row["status"] = bill_status(row)
    if status is not None:
        rows = [row for row in rows if row["status"] == status]
    return rows


@router.get("/{bill_id}")
def get_bill(bill_id: int) -> dict:
    """The bill as the list's rows carry it, with who added it and who last
    changed it; an unknown id gets read_or_404's sentence."""
    with db.get_engine().connect() as connection:
        return _row(connection, bill_id)


@router.post("", status_code=201)
def create_bill(payload: BillIn, user: str = Depends(auth.current_user)) -> dict:
    with db.get_engine().begin() as connection:
        values = payload.model_dump()
        require_exists(
            connection, db.organizations, values["organization_id"], "Organization"
        )
        values["bill_number"] = _number(
            connection, values["organization_id"], values["bill_number"]
        )
        values["due_date"] = _due_date(values["bill_date"], values["due_date"])
        values["total_cents"] = _total(values["amount_cents"], values["tax_cents"])
        result = connection.execute(
            db.bills.insert().values(**stamp_created(values, user))
        )
        bill_id = db.inserted_id(result)
        # The bill posts with the record, on the bill's own day.
        books.post(
            connection,
            entry_date=values["bill_date"],
            event="add_bill",
            record_kind="bill",
            record_id=bill_id,
            lines=books.bill_lines(values["category"], values["total_cents"]),
            user=user,
        )
        return _row(connection, bill_id)


@router.put("/{bill_id}")
def update_bill(
    bill_id: int,
    payload: BillIn,
    user: str = Depends(auth.current_user),
) -> dict:
    with db.get_engine().begin() as connection:
        existing = _locked_bill(connection, bill_id)
        values = payload.model_dump()
        require_exists(
            connection, db.organizations, values["organization_id"], "Organization"
        )
        values["bill_number"] = _number(
            connection, values["organization_id"], values["bill_number"], bill_id
        )
        values["due_date"] = _due_date(values["bill_date"], values["due_date"])
        values["total_cents"] = _total(values["amount_cents"], values["tax_cents"])
        # An edit never changes whether the bill is paid; the paid and unpaid
        # actions own that, so paid_date is left out of the save entirely.
        values = stamp_updated(existing, values, user)
        connection.execute(
            db.bills.update().where(db.bills.c.id == bill_id).values(**values)
        )
        if "updated_by" in values:
            # A save that changed something moves the books: the bill's own
            # entry, and the cash entry too while the bill is paid.
            _repost(
                connection,
                bill_id,
                ("add_bill", "change_bill"),
                entry_date=values["bill_date"],
                lines=books.bill_lines(values["category"], values["total_cents"]),
                user=user,
            )
            if existing["paid_date"] is not None:
                _repost(
                    connection,
                    bill_id,
                    ("pay_bill",),
                    entry_date=existing["paid_date"],
                    lines=books.paid_lines(values["total_cents"]),
                    user=user,
                    post_event="pay_bill",
                )
        return _row(connection, bill_id)


@router.delete("/{bill_id}")
def delete_bill(bill_id: int, user: str = Depends(auth.current_user)) -> dict:
    with db.get_engine().begin() as connection:
        existing = _locked_bill(connection, bill_id)
        # What stands for the bill goes, and its cash entry too while it is
        # paid — both reversed, never deleted.
        _cancel(connection, bill_id, ("add_bill", "change_bill"), "delete_bill", user)
        if existing["paid_date"] is not None:
            _cancel(connection, bill_id, ("pay_bill",), "delete_bill", user)
        connection.execute(db.bills.delete().where(db.bills.c.id == bill_id))
    # A bill holds no other records, so nothing goes with it.
    return {"counts": {}}


@router.post("/{bill_id}/paid")
def mark_paid(
    bill_id: int,
    payload: PaidIn | None = None,
    user: str = Depends(auth.current_user),
) -> dict:
    with db.get_engine().begin() as connection:
        existing = _locked_bill(connection, bill_id)
        day = payload.day if payload and payload.day else date.today()
        values = stamp_updated(existing, {"paid_date": day}, user)
        changed = "updated_by" in values
        connection.execute(
            db.bills.update().where(db.bills.c.id == bill_id).values(**values)
        )
        if changed and existing["paid_date"] is None:
            # Marked paid: Payable down, Cash up, on the day it was paid.
            books.post(
                connection,
                entry_date=day,
                event="pay_bill",
                record_kind="bill",
                record_id=bill_id,
                lines=books.paid_lines(existing["total_cents"]),
                user=user,
            )
        elif changed:
            # Paid already and paid on another day: the cash entry moves,
            # reversed on the old day and posted on the new one.
            _repost(
                connection,
                bill_id,
                ("pay_bill",),
                entry_date=day,
                lines=books.paid_lines(existing["total_cents"]),
                user=user,
                post_event="pay_bill",
            )
        return _row(connection, bill_id)


@router.post("/{bill_id}/unpaid")
def mark_unpaid(bill_id: int, user: str = Depends(auth.current_user)) -> dict:
    with db.get_engine().begin() as connection:
        existing = _locked_bill(connection, bill_id)
        values = stamp_updated(existing, {"paid_date": None}, user)
        changed = "updated_by" in values
        connection.execute(
            db.bills.update().where(db.bills.c.id == bill_id).values(**values)
        )
        if changed and existing["paid_date"] is not None:
            _cancel(connection, bill_id, ("pay_bill",), "unpay_bill", user)
        return _row(connection, bill_id)
