"""Day-by-day simulation. Decide after the close, trade at the next open, pay every cost."""
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .data import Market
from .decision import Decision, decide
from .risk import RiskDesk, average_range


@dataclass
class Position:
    symbol: str
    shares: int
    entry_date: pd.Timestamp
    entry_price: float
    cost: float          # rupees paid, charges included
    stop: float
    planned_risk: float  # rupees lost if the stop fills exactly
    account: float       # account value when the trade was sized
    reason: str
    votes: dict
    score: float


@dataclass
class Result:
    equity: pd.Series
    exposure: pd.Series      # share of the account invested
    trades: pd.DataFrame
    risk_events: list
    decisions: list = field(default_factory=list)  # filled only when record=True
    blocked: dict = field(default_factory=dict)    # (day, column) -> why a BUY was not acted on
    open_positions: list = field(default_factory=list)


class Backtest:
    def __init__(self, market: Market, votes: dict, sectors: dict, config: dict, start: str, end: str):
        self.config, self.sectors = config, sectors
        self.dates = market.dates
        self.symbols = list(market.close.columns)
        self.first = self.dates.searchsorted(pd.Timestamp(start))
        self.last = self.dates.searchsorted(pd.Timestamp(end), side="right") - 1
        # Plain arrays keep the daily loop fast.
        self.open, self.low = market.open.to_numpy(), market.low.to_numpy()
        self.close = market.close.ffill().to_numpy()
        self.member = market.member.to_numpy()
        self.range = average_range(market).to_numpy()
        self.votes = {name: votes[name].to_numpy() for name in config["weights"]}
        self.complete = np.all([np.isfinite(v) for v in self.votes.values()], axis=0) & np.isfinite(self.range)

    def run(self, record: bool = False) -> Result:
        self.cash = float(self.config["position"]["capital"])
        self.held: dict[int, Position] = {}
        self.trades: list[dict] = []
        self.blocked: dict[tuple, str] = {}
        desk = RiskDesk(self.config)
        equity, exposure, log = [], [], []
        to_sell, to_buy = self._decide(self.first - 1, desk, log if record else None)

        for day in range(self.first, self.last + 1):
            for column, why in to_sell:
                self._sell_at_open(day, column, why)
            for column, decision in to_buy:
                self._buy_at_open(day, column, decision, desk)
            self._check_stops(day)

            invested = sum(p.shares * self.close[day, c] for c, p in self.held.items())
            equity.append(self.cash + invested)
            exposure.append(invested / equity[-1])
            desk.close_of_day(self.dates[day], equity[-1])
            to_sell, to_buy = self._decide(day, desk, log if record else None)

        days = self.dates[self.first:self.last + 1]
        return Result(pd.Series(equity, index=days), pd.Series(exposure, index=days),
                      pd.DataFrame(self.trades), desk.events, log, self.blocked, list(self.held.values()))

    def _decide(self, day: int, desk: RiskDesk, log: list | None):
        """After the close: ask the engine about every stock, then apply portfolio limits."""
        sells, wanted = [], []
        for column in sorted(set(np.flatnonzero(self.member[day])) | set(self.held)):
            held = column in self.held
            if held and desk.halted:
                sells.append((column, "Overall loss limit hit: everything is sold."))
                continue
            if held and not self.member[day, column]:
                sells.append((column, "The stock left the Nifty 50."))
                continue
            if not self.complete[day, column]:
                continue  # not enough history for all five votes
            votes = {name: float(table[day, column]) for name, table in self.votes.items()}
            decision = decide(votes, held, self.config)
            if decision.action == "SELL":
                sells.append((column, decision.reason))
            elif decision.action == "BUY":
                wanted.append((column, decision))
            if log is not None:
                log.append((day, column, votes, decision))
        return sells, self._apply_portfolio_limits(day, sells, wanted, desk)

    def _apply_portfolio_limits(self, day: int, sells: list, wanted: list, desk: RiskDesk) -> list:
        """Best scores first. Each wanted stock is either chosen or blocked with a reason."""
        rules = self.config["position"]
        leaving = {column for column, _ in sells}
        sectors = [self._sector(c) for c in self.held if c not in leaving]
        chosen = []
        for column, decision in sorted(wanted, key=lambda item: -item[1].score):
            sector = self._sector(column)
            if desk.risk_scale == 0:
                self.blocked[day, column] = desk.status
            elif len(sectors) >= rules["max_positions"]:
                self.blocked[day, column] = f"all {rules['max_positions']} places are taken"
            elif sectors.count(sector) >= rules["max_per_sector"]:
                self.blocked[day, column] = f"already {rules['max_per_sector']} holdings in {sector}"
            else:
                sectors.append(sector)
                chosen.append((column, decision))
        return chosen

    def _sector(self, column: int) -> str:
        return self.sectors[self.symbols[column]]

    def _buy_at_open(self, day: int, column: int, decision: Decision, desk: RiskDesk) -> None:
        costs = self.config["costs"]
        if not np.isfinite(self.open[day, column]):
            return  # no trading in this stock today
        price = self.open[day, column] * (1 + costs["slippage"])
        distance = self.config["position"]["stop_atr"] * self.range[day - 1, column]
        shares = desk.shares_to_buy(price, distance, self.cash)
        if shares == 0:
            return
        cost = shares * price * (1 + costs["buy_rate"])
        self.cash -= cost
        votes = {name: float(table[day - 1, column]) for name, table in self.votes.items()}
        self.held[column] = Position(self.symbols[column], shares, self.dates[day], price, cost,
                                     price - distance, shares * distance, desk.equity,
                                     decision.reason, votes, decision.score)

    def _sell_at_open(self, day: int, column: int, why: str) -> None:
        quoted = self.open[day, column]
        if not np.isfinite(quoted):
            quoted = self.close[day, column]  # no longer trades (HDFC Ltd after its merger): last close
        self._close(day, column, quoted, why)

    def _check_stops(self, day: int) -> None:
        """A stop fills at its price, or at the open if the stock gapped below it."""
        for column, position in list(self.held.items()):
            if self.low[day, column] <= position.stop:
                self._close(day, column, min(position.stop, self.open[day, column]), "Stop-loss hit.")

    def _close(self, day: int, column: int, quoted: float, why: str) -> None:
        costs, position = self.config["costs"], self.held.pop(column)
        price = quoted * (1 - costs["slippage"])
        proceeds = position.shares * price * (1 - costs["sell_rate"]) - costs["sell_fee"]
        self.cash += proceeds
        profit = proceeds - position.cost
        self.trades.append({
            "symbol": position.symbol, "entry_date": position.entry_date, "exit_date": self.dates[day],
            "entry_price": position.entry_price, "exit_price": price, "shares": position.shares,
            "profit": profit, "return": profit / position.cost, "planned_risk": position.planned_risk,
            "account": position.account,
            "days": day - self.dates.get_loc(position.entry_date), "score": position.score,
            "entry_reason": position.reason, "exit_reason": why, "votes": position.votes,
        })
