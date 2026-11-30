"""The four checks that stand over the books, and only those.

Every entry balances; the books as a whole balance; Receivable equals what the
issued invoices say is still owed; Payable equals the total of the unpaid bills.
``test_books.py`` imports the four assertion functions and runs them against its
own database after every kind of change, and no later change may edit this file
(docs/specs/accounting.md decision 9).
"""

from app import db, invoice_state
from sqlalchemy import func, select


def _totals(connection, account: str) -> tuple[int, int]:
    """Every debit and credit posted to one account, from the lines alone."""
    debits, credits = connection.execute(
        select(
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        ).where(db.journal_lines.c.account == account)
    ).one()
    return int(debits), int(credits)


def assert_every_entry_balances(connection) -> None:
    """Each entry's own debits equal its own credits, to the cent.

    An entry is only ever written with its legs together and after they are
    checked, so an entry with no lines cannot exist; this reads the ones that
    are there.
    """
    rows = connection.execute(
        select(
            db.journal_entries.c.id,
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        )
        .select_from(
            db.journal_entries.join(
                db.journal_lines, db.journal_lines.c.entry_id == db.journal_entries.c.id
            )
        )
        .group_by(db.journal_entries.c.id)
    ).all()
    for entry_id, debits, credits in rows:
        assert debits == credits, (
            f"entry {entry_id} does not balance: {debits} debit against "
            f"{credits} credit"
        )


def assert_the_books_balance(connection) -> None:
    """The books as a whole: every debit equals every credit."""
    debits, credits = connection.execute(
        select(
            func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
        )
    ).one()
    assert debits == credits, f"the books do not balance: {debits} against {credits}"


def assert_receivable_equals_what_the_invoices_say_is_still_owed(
    connection,
) -> None:
    """Receivable holds exactly what the issued invoices have left to pay."""
    paid = dict(
        connection.execute(
            select(
                db.payments.c.invoice_id,
                func.coalesce(func.sum(db.payments.c.amount_cents), 0),
            ).group_by(db.payments.c.invoice_id)
        ).all()
    )
    owed = 0
    for invoice_id, total_cents in connection.execute(
        select(db.invoices.c.id, db.invoices.c.total_cents).where(
            db.invoices.c.status == invoice_state.ISSUED
        )
    ):
        owed += int(total_cents) - int(paid.get(invoice_id, 0))
    debits, credits = _totals(connection, "receivable")
    assert debits - credits == owed, (
        f"Receivable holds {debits - credits}, the invoices say {owed} is owed"
    )


def assert_payable_equals_the_unpaid_bills(connection) -> None:
    """Payable holds exactly the totals of the bills still unpaid."""
    unpaid = connection.execute(
        select(func.coalesce(func.sum(db.bills.c.total_cents), 0)).where(
            db.bills.c.paid_date.is_(None)
        )
    ).scalar_one()
    debits, credits = _totals(connection, "payable")
    assert credits - debits == int(unpaid), (
        f"Payable holds {credits - debits}, the unpaid bills come to {unpaid}"
    )


def test_every_entry_balances(engine):
    with engine.connect() as connection:
        assert_every_entry_balances(connection)


def test_the_books_balance(engine):
    with engine.connect() as connection:
        assert_the_books_balance(connection)


def test_receivable_equals_what_the_invoices_say_is_still_owed(engine):
    with engine.connect() as connection:
        assert_receivable_equals_what_the_invoices_say_is_still_owed(connection)


def test_payable_equals_the_unpaid_bills(engine):
    with engine.connect() as connection:
        assert_payable_equals_the_unpaid_bills(connection)
