"""Each factor, checked against a tiny market small enough to work out by hand."""
import numpy as np
import pandas as pd
import pytest

from quorum import factors
from quorum.data import Market

DAYS = pd.bdate_range("2020-01-01", periods=260)
STOCKS = ["A", "B", "C"]


def tiny_market(**changes) -> Market:
    """Three stocks and 260 quiet days. A test changes only the table it is about."""
    flat = pd.DataFrame(100.0, index=DAYS, columns=STOCKS)
    calm = pd.Series(15.0, index=DAYS)
    tables = {name: flat for name in ("open", "high", "low", "close")}
    tables |= {"delivery_share": flat / 200, "member": flat > 0, "index_open": calm, "index_close": calm, "vix": calm}
    return Market(**{**tables, **changes})


def growing(**daily) -> pd.DataFrame:
    """Prices that start at 100 and grow by a fixed share a day."""
    return pd.DataFrame({name: 100 * (1 + rate) ** np.arange(len(DAYS)) for name, rate in daily.items()}, index=DAYS)


def test_leadership_ranks_the_strongest_stock_first():
    vote = factors.leadership(tiny_market(close=growing(A=0.002, B=0.0, C=-0.002))).iloc[-1]
    assert vote.to_dict() == {"A": 1, "B": 0, "C": -1}


def test_leadership_ignores_the_last_week():
    close = growing(A=0.002, B=0.0, C=-0.002)
    before = factors.leadership(tiny_market(close=close)).iloc[-1]
    close.iloc[-5:, 2] *= 10  # C jumps tenfold this week
    assert factors.leadership(tiny_market(close=close)).iloc[-1].equals(before)


def test_dip_prefers_the_stock_that_fell_this_week():
    close = growing(A=0.0, B=0.0, C=0.0)
    close.iloc[-3:, 0], close.iloc[-3:, 1] = 90, 110
    assert factors.dip(tiny_market(close=close)).iloc[-1].to_dict() == {"A": 1, "B": -1, "C": 0}


def test_breadth_is_the_share_of_stocks_in_an_uptrend():
    vote = factors.breadth(tiny_market(close=growing(A=0.001, B=0.001, C=-0.001))).iloc[-1]
    assert vote.tolist() == pytest.approx([1 / 3] * 3)  # two of three are up, on a scale from -1 to +1


def test_calm_votes_against_when_fear_jumps():
    vix = pd.Series(15.0, index=DAYS)
    assert factors.calm(tiny_market(vix=vix)).iloc[-1].tolist() == [0, 0, 0]
    vix.iloc[-1] = 30
    assert factors.calm(tiny_market(vix=vix)).iloc[-1].tolist() == [-1, -1, -1]


def test_take_home_compares_a_stock_with_its_own_habit():
    delivered = pd.DataFrame({"A": 0.3, "B": 0.8, "C": 0.5}, index=DAYS)
    delivered.iloc[-10:, 0] = 0.4  # A is still the lowest, but far above its own habit
    delivered.iloc[-10:, 1] = 0.7
    assert factors.take_home(tiny_market(delivery_share=delivered)).iloc[-1].to_dict() == {"A": 1, "B": -1, "C": 0}


def test_stocks_outside_the_index_get_no_vote_and_do_not_shift_the_ranks():
    member = pd.DataFrame(True, index=DAYS, columns=STOCKS)
    member["B"] = False
    vote = factors.leadership(tiny_market(close=growing(A=0.002, B=0.009, C=-0.002), member=member)).iloc[-1]
    assert vote["A"] == 1 and vote["C"] == -1 and np.isnan(vote["B"])
