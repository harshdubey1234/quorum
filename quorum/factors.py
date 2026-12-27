"""The five factors. Each one answers a different question and votes from -1 (against) to +1 (for).

A factor is a function that takes the market and returns a date x symbol table of votes.
Every vote uses only that day's close and earlier. To add a factor, write a function, add it to
FACTORS, and give it a weight in config.toml.
"""
import pandas as pd

from .data import Market


def leadership(market: Market) -> pd.DataFrame:
    """Is this stock beating the other 49? Six-month return, ranked; the last week is skipped."""
    six_months = market.close.shift(5) / market.close.shift(126) - 1
    return rank_vote(six_months, market)


def dip(market: Market) -> pd.DataFrame:
    """Is it cheaper than last week, relative to the pack? Short drops in big stocks tend to refill."""
    week = market.close / market.close.shift(5) - 1
    return rank_vote(-week, market)


def breadth(market: Market) -> pd.DataFrame:
    """Is the whole market healthy? Share of Nifty 50 stocks above their own 200-day average."""
    average = market.close.rolling(200, min_periods=150).mean()
    above = ((market.close > average) & market.member).sum(axis=1) / market.member.sum(axis=1)
    return same_for_all((above - 0.5) * 2, market)


def calm(market: Market) -> pd.DataFrame:
    """Is fear fading or building? India VIX against its own 50-day average."""
    stretch = market.vix / market.vix.rolling(50).mean() - 1
    return same_for_all(-stretch / 0.25, market)


def take_home(market: Market) -> pd.DataFrame:
    """Are buyers keeping their shares? The original factor.

    NSE publishes how many traded shares were actually delivered, not flipped the same day.
    We compare a stock's last 10 days with its own 60-day habit, then rank the change.
    """
    recent = market.delivery_share.rolling(10, min_periods=8).mean()
    habit = market.delivery_share.rolling(60, min_periods=50).mean()
    return rank_vote(recent / habit - 1, market)


FACTORS = {
    "leadership": leadership,
    "dip": dip,
    "breadth": breadth,
    "calm": calm,
    "take_home": take_home,
}


def all_votes(market: Market) -> dict[str, pd.DataFrame]:
    return {name: factor(market) for name, factor in FACTORS.items()}


def rank_vote(values: pd.DataFrame, market: Market) -> pd.DataFrame:
    """Rank a value among that day's index members: best stock +1, worst stock -1."""
    ranks = values.where(market.member).rank(axis=1)
    count = ranks.count(axis=1)
    return ranks.sub(1).div(count - 1, axis=0) * 2 - 1


def same_for_all(vote: pd.Series, market: Market) -> pd.DataFrame:
    """A market-wide vote: every stock gets the same number."""
    clipped = vote.clip(-1, 1)
    return pd.DataFrame({symbol: clipped for symbol in market.close.columns}).where(market.member)
