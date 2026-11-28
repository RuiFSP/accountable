"""The months every area's charts by month show: the last 12, ending with this one."""

from calendar import monthrange
from datetime import date

COUNT = 12
FORECAST_COUNT = 3
"""How many month ends the cash flow forecast runs through (dashboard decision 25)."""


def month_key(day: date) -> str:
    """The bucket key for a day, such as "2026-10"."""
    return f"{day.year}-{day.month:02d}"


def last_month_starts(today: date, count: int = COUNT) -> list[date]:
    """The first day of each of the last ``count`` months, oldest first."""
    index = today.year * 12 + today.month - 1
    starts = []
    for back in range(count - 1, -1, -1):
        year, month = divmod(index - back, 12)
        starts.append(date(year, month + 1, 1))
    return starts


def month_end(day: date) -> date:
    """The last day of the day's own month."""
    return date(day.year, day.month, monthrange(day.year, day.month)[1])


def forecast_month_ends(today: date, count: int = FORECAST_COUNT) -> list[date]:
    """The month ends the forecast runs through: this month's, then the next
    ones — so a today of Jan 31 gives Jan 31, Feb 28 and Mar 31 in a common year."""
    ends = []
    year, month = today.year, today.month
    for _ in range(count):
        ends.append(date(year, month, monthrange(year, month)[1]))
        year, month = divmod(year * 12 + month, 12)
        month += 1
    return ends
