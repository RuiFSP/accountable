from datetime import date

from app import months


def test_the_last_twelve_months_end_with_this_one():
    starts = months.last_month_starts(date(2026, 11, 25))
    assert len(starts) == 12
    assert starts[0] == date(2025, 12, 1)
    assert starts[-1] == date(2026, 11, 1)


def test_the_months_cross_the_turn_of_a_year():
    starts = months.last_month_starts(date(2026, 2, 1), count=3)
    assert starts == [date(2025, 12, 1), date(2026, 1, 1), date(2026, 2, 1)]


def test_a_month_key_is_the_year_and_month():
    assert months.month_key(date(2026, 10, 31)) == "2026-10"
    assert months.month_key(date(2026, 1, 1)) == "2026-01"


def test_three_forecast_month_ends_start_with_this_month():
    ends = months.forecast_month_ends(date(2026, 11, 14))

    assert ends == [date(2026, 11, 30), date(2026, 12, 31), date(2027, 1, 31)]


def test_forecast_month_ends_from_a_month_end_cross_the_year():
    # Jan 31 giving Jan 31, Feb 28, Mar 31: the first end is today itself,
    # and February of a common year has 28 days.
    ends = months.forecast_month_ends(date(2026, 1, 31))

    assert ends == [date(2026, 1, 31), date(2026, 2, 28), date(2026, 3, 31)]


def test_a_forecast_month_end_keeps_leap_february():
    assert months.forecast_month_ends(date(2028, 2, 15))[0] == date(2028, 2, 29)


def test_a_month_end_is_the_last_day_of_its_month():
    assert months.month_end(date(2026, 2, 3)) == date(2026, 2, 28)
    assert months.month_end(date(2026, 6, 30)) == date(2026, 6, 30)
