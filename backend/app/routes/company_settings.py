"""The team's company settings: one row, read and replaced, and the logo."""

import base64
import re
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from app import auth, books, db, documents, images, tax

router = APIRouter(prefix="/api/settings", tags=["settings"])

TAX_RATE_MAX_THOUSANDTHS = 100_000  # 100%
PAYMENT_TERMS_MAX_DAYS = 365
PREFIX_MAX_LENGTH = 10

NAME_REQUIRED = "The company name is required."
EMAIL_INVALID = "The email must look like an email."
MODEL_REQUIRED = "The Copilot model is required."
MODEL_MAX_LENGTH = 100
MODEL_TOO_LONG = "The Copilot model can be at most 100 characters."
TAX_RATE_RANGE = "The tax rate must be between 0 and 100."
PAYMENT_TERMS_RANGE = "Payment terms must be a whole number of days from 0 to 365."
PREFIX_INVALID = "A prefix can be at most 10 characters of letters, digits and hyphens."
DESIGN_INVALID = "The invoice design is Classic, Modern or Compact."
ACCENT_INVALID = "The accent is a hex color: # followed by six digits."
ACCENT_CONTRAST = "The accent is too light to read on white. Choose a darker color."
OPENING_PAIR = "The opening cash balance and its date must be filled in together."
OPENING_AMOUNT_RANGE = (
    "Keep the opening cash balance between -$21,474,836.47 and $21,474,836.47."
)
OPENING_DATE_INVALID = (
    "The opening balance date must be a plain calendar date, such as 2026-11-01."
)

EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
PREFIX_PATTERN = re.compile(r"[A-Za-z0-9-]+")
HEX_PATTERN = re.compile(r"#[0-9A-Fa-f]{6}")
DATE_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}")


class CompanySettingsIn(BaseModel):
    name: str
    address: str | None = None
    email: str | None = None
    phone: str | None = None
    tax_label: str | None = None
    tax_rate_thousandths: int = 0
    payment_terms_days: int = 0
    quote_prefix: str | None = None
    invoice_prefix: str | None = None
    invoice_design: str = documents.DEFAULT_INVOICE_DESIGN
    accent_color: str = documents.DEFAULT_ACCENT_COLOR
    opening_balance_cents: int | None = None
    opening_balance_date: str | None = None
    copilot_model: str = db.DEFAULT_COPILOT_MODEL


class LogoIn(BaseModel):
    content_type: str
    data: str  # the logo's bytes, base64


def _text(value: str | None) -> str | None:
    """Optional text trimmed, with a blank becoming nothing."""
    if value is None:
        return None
    trimmed = value.strip()
    return trimmed or None


def _prefix(value: str | None) -> str | None:
    trimmed = _text(value)
    if trimmed is None:
        return None
    if len(trimmed) > PREFIX_MAX_LENGTH or not PREFIX_PATTERN.fullmatch(trimmed):
        raise HTTPException(status_code=400, detail=PREFIX_INVALID)
    return trimmed


def _accent(value: str) -> str:
    """The accent, if it is a hex color that keeps text readable on white."""
    if not HEX_PATTERN.fullmatch(value):
        raise HTTPException(status_code=400, detail=ACCENT_INVALID)
    if not documents.accent_is_readable(value):
        raise HTTPException(status_code=400, detail=ACCENT_CONTRAST)
    return value


def _opening_day(value: str | None) -> date | None:
    """The date the pair applies to: blank is nothing, anything else a calendar date."""
    day = _text(value)
    if day is None:
        return None
    if not DATE_PATTERN.fullmatch(day):
        raise HTTPException(status_code=400, detail=OPENING_DATE_INVALID)
    try:
        return date.fromisoformat(day)
    except ValueError:
        raise HTTPException(status_code=400, detail=OPENING_DATE_INVALID) from None


def _opening_pair(payload: CompanySettingsIn) -> tuple[int | None, date | None]:
    """The opening balance pair: both filled or both blank, the amount signed
    and within the money columns' limit (company-settings decision 27)."""
    cents = payload.opening_balance_cents
    day = _opening_day(payload.opening_balance_date)
    if (cents is None) != (day is None):
        raise HTTPException(status_code=400, detail=OPENING_PAIR)
    if cents is not None and abs(cents) > tax.MAX_AMOUNT_CENTS:
        raise HTTPException(status_code=400, detail=OPENING_AMOUNT_RANGE)
    return cents, day


def _checked(payload: CompanySettingsIn) -> dict:
    """Every field trimmed and checked with the same rules the page applies."""
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail=NAME_REQUIRED)
    email = _text(payload.email)
    if email is not None and not EMAIL_PATTERN.fullmatch(email):
        raise HTTPException(status_code=400, detail=EMAIL_INVALID)
    if not 0 <= payload.tax_rate_thousandths <= TAX_RATE_MAX_THOUSANDTHS:
        raise HTTPException(status_code=400, detail=TAX_RATE_RANGE)
    if not 0 <= payload.payment_terms_days <= PAYMENT_TERMS_MAX_DAYS:
        raise HTTPException(status_code=400, detail=PAYMENT_TERMS_RANGE)
    if payload.invoice_design not in documents.INVOICE_DESIGNS:
        raise HTTPException(status_code=400, detail=DESIGN_INVALID)
    quote_prefix = _prefix(payload.quote_prefix)
    invoice_prefix = _prefix(payload.invoice_prefix)
    accent = _accent(payload.accent_color)
    opening_cents, opening_day = _opening_pair(payload)
    model = _text(payload.copilot_model)
    if model is None:
        raise HTTPException(status_code=400, detail=MODEL_REQUIRED)
    if len(model) > MODEL_MAX_LENGTH:
        raise HTTPException(status_code=400, detail=MODEL_TOO_LONG)
    return {
        "name": name,
        "address": _text(payload.address),
        "email": email,
        "phone": _text(payload.phone),
        "tax_label": _text(payload.tax_label),
        "tax_rate_thousandths": payload.tax_rate_thousandths,
        "payment_terms_days": payload.payment_terms_days,
        "quote_prefix": quote_prefix,
        "invoice_prefix": invoice_prefix,
        "invoice_design": payload.invoice_design,
        "accent_color": accent,
        "opening_balance_cents": opening_cents,
        "opening_balance_date": opening_day,
        "copilot_model": model,
    }


def _as_reply(row: dict) -> dict:
    """The row with its moment in UTC, and without the logo's bytes.

    The logo is served at its own address; JSON only says whether one is
    uploaded and what it is.
    """
    moment = row["updated_at"]
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    kept = {key: value for key, value in row.items() if key != "logo_data"}
    return {**kept, "updated_at": moment}


@router.get("")
def get_settings() -> dict:
    with db.get_engine().connect() as connection:
        return _as_reply(documents.current_settings(connection))


def _locked_settings(connection) -> dict:
    """The settings row, after taking it for this transaction.

    The same no-op-update lock `_locked_bill` takes: the row is held until
    this transaction ends, so the pair the opening entry is decided from —
    whether it changed, and from what — is the pair the row holds now rather
    than one read before another save wrote.
    """
    connection.execute(
        db.company_settings.update()
        .where(db.company_settings.c.id == 1)
        .values(updated_by=db.company_settings.c.updated_by)
    )
    return documents.current_settings(connection)


@router.put("")
def save_settings(
    payload: CompanySettingsIn, user: str = Depends(auth.current_user)
) -> dict:
    """Replace every setting, crediting the user only when a stored value differs."""
    values = _checked(payload)
    with db.get_engine().begin() as connection:
        existing = _locked_settings(connection)
        if any(existing[name] != value for name, value in values.items()):
            values["updated_by"] = user
            values["updated_at"] = datetime.now(UTC).replace(tzinfo=None)
            connection.execute(
                db.company_settings.update()
                .where(db.company_settings.c.id == 1)
                .values(**values)
            )
            _post_opening(connection, existing, values, user)
        return _as_reply(documents.current_settings(connection))


def _post_opening(connection, existing: dict, values: dict, user: str) -> None:
    """The opening pair's entry: set, changed or cleared.

    A pair left alone posts nothing, and so does a save that only moved some
    other field; a changed pair reverses the entry that stands — on its own
    day — and posts the new one on the new day, and a cleared pair only
    reverses.
    """
    was = (existing["opening_balance_cents"], existing["opening_balance_date"])
    now = (values["opening_balance_cents"], values["opening_balance_date"])
    if was == now:
        return
    if was[0] is not None and was[1] is not None:
        posted = books.standing_entry(
            connection, "settings", existing["id"], ("opening_balance",)
        )
        if posted is not None:
            books.reverse(connection, posted, event="opening_balance", user=user)
    if now[0] is not None and now[1] is not None:
        books.post(
            connection,
            entry_date=now[1],
            event="opening_balance",
            record_kind="settings",
            record_id=existing["id"],
            lines=books.opening_lines(now[0]),
            user=user,
        )


@router.get("/logo")
def get_logo() -> Response:
    """The uploaded logo's bytes, with the type its bytes really carry."""
    with db.get_engine().connect() as connection:
        settings = documents.current_settings(connection)
    if settings["logo_data"] is None:
        raise HTTPException(status_code=404, detail="Logo not found")
    return Response(
        content=settings["logo_data"], media_type=settings["logo_content_type"]
    )


@router.put("/logo")
def save_logo(payload: LogoIn, user: str = Depends(auth.current_user)) -> dict:
    """Keep the uploaded logo in the settings row: Render's disk keeps no files."""
    try:
        data = base64.b64decode(payload.data, validate=True)
    except ValueError:
        raise HTTPException(status_code=400, detail=images.NOT_AN_IMAGE) from None
    content_type = images.checked_type(data)
    with db.get_engine().begin() as connection:
        existing = documents.current_settings(connection)
        if (existing["logo_data"], existing["logo_content_type"]) != (
            data,
            content_type,
        ):
            _touch_logo(
                connection, user, logo_data=data, logo_content_type=content_type
            )
        return _as_reply(documents.current_settings(connection))


@router.delete("/logo")
def delete_logo(user: str = Depends(auth.current_user)) -> dict:
    """Remove an uploaded logo; the letterhead goes back to the name alone."""
    with db.get_engine().begin() as connection:
        existing = documents.current_settings(connection)
        if existing["logo_data"] is not None:
            _touch_logo(connection, user, logo_data=None, logo_content_type=None)
        return _as_reply(documents.current_settings(connection))


def _touch_logo(connection, user: str, **values) -> None:
    connection.execute(
        db.company_settings.update()
        .where(db.company_settings.c.id == 1)
        .values(
            **values,
            updated_by=user,
            updated_at=datetime.now(UTC).replace(tzinfo=None),
        )
    )
