"""Load the packaged market data as date x symbol tables."""
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


@dataclass(frozen=True)
class Market:
    """Everything known about the market up to the last date in the tables."""
    open: pd.DataFrame
    high: pd.DataFrame
    low: pd.DataFrame
    close: pd.DataFrame
    delivery_share: pd.DataFrame  # delivered shares / traded shares, 0 to 1
    member: pd.DataFrame          # True on days the stock was in the Nifty 50
    index_open: pd.Series
    index_close: pd.Series
    vix: pd.Series

    @property
    def dates(self) -> pd.DatetimeIndex:
        return self.close.index

    def until(self, date) -> "Market":
        """The same market with every later day removed, so nothing downstream can see it."""
        return Market(**{name: table.loc[:date] for name, table in vars(self).items()})


def load_market() -> Market:
    prices = pd.read_csv(DATA_DIR / "prices.csv.gz", parse_dates=["date"])
    prices["delivery_share"] = prices["delivered"] / prices["volume"]
    tables = {
        column: prices.pivot(index="date", columns="symbol", values=column)
        for column in ["open", "high", "low", "close", "delivery_share"]
    }
    index = pd.read_csv(DATA_DIR / "market.csv", parse_dates=["date"], index_col="date")
    member = membership_table(tables["close"].index, tables["close"].columns)
    return Market(**tables, member=member, index_open=index["open"], index_close=index["close"], vix=index["vix"])


def membership_table(dates: pd.DatetimeIndex, symbols: pd.Index) -> pd.DataFrame:
    """Who was in the index on each day. Using today's list for the past would be cheating."""
    spells = pd.read_csv(DATA_DIR / "membership.csv", parse_dates=["joined", "left"])
    table = pd.DataFrame(False, index=dates, columns=symbols)
    for spell in spells.itertuples():
        last = spell.left - pd.Timedelta(days=1) if pd.notna(spell.left) else dates[-1]
        table.loc[spell.joined:last, spell.symbol] = True
    return table


def load_sectors() -> dict[str, str]:
    return pd.read_csv(DATA_DIR / "sectors.csv", index_col="symbol")["sector"].to_dict()
