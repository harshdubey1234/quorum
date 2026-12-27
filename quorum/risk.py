"""Risk rules. They can only shrink or block a trade, never start one."""
import pandas as pd

from .data import Market


def average_range(market: Market, days: int = 20) -> pd.DataFrame:
    """Average true range: how far a stock normally travels in a day, gaps included."""
    previous = market.close.shift(1)
    high = market.high.where(market.high > previous, previous)
    low = market.low.where(market.low < previous, previous)
    return (high - low).rolling(days, min_periods=days).mean()


class RiskDesk:
    """Watches the account and says how much a new trade may risk."""

    def __init__(self, config: dict):
        self.position, self.limits = config["position"], config["limits"]
        costs = config["costs"]
        self.round_trip_cost = costs["buy_rate"] + costs["sell_rate"] + costs["slippage"]
        self.peak = self.equity = self.month_start = float(self.position["capital"])
        self.month = None
        self.halted = False
        self.risk_scale = 1.0  # 1 normal, 0.5 in a drawdown, 0 when new buys are blocked
        self.status = "normal"
        self.events: list[dict] = []

    def close_of_day(self, date: pd.Timestamp, equity: float) -> None:
        """Re-check every account limit against today's closing value."""
        if (date.year, date.month) != self.month:
            self.month, self.month_start = (date.year, date.month), self.equity
        self.equity = equity
        self.peak = max(self.peak, equity)
        drawdown = 1 - equity / self.peak
        this_month = equity / self.month_start - 1

        if self.halted or drawdown >= self.limits["max_drawdown"]:
            self.halted, scale, status = True, 0.0, "halted: overall loss limit"
        elif this_month <= -self.limits["monthly_loss"]:
            scale, status = 0.0, "no new buys: monthly loss limit"
        elif self.limits["pause_at_target"] and this_month >= self.limits["monthly_target"]:
            scale, status = 0.0, "no new buys: monthly target reached"
        elif drawdown >= self.limits["half_risk_drawdown"]:
            scale, status = 0.5, "half risk: in a drawdown"
        else:
            scale, status = 1.0, "normal"
        if status != self.status:
            self.events.append({"date": date, "status": status, "equity": equity, "drawdown": drawdown})
        self.risk_scale, self.status = scale, status

    def shares_to_buy(self, price: float, stop_distance: float, cash: float) -> int:
        """Size the trade so that hitting the stop, charges included, stays inside the risk budget."""
        loss_per_share = stop_distance + price * self.round_trip_cost
        by_risk = self.equity * self.position["risk_per_trade"] * self.risk_scale / loss_per_share
        by_size = self.equity * self.position["max_position"] * self.risk_scale / price
        by_cash = cash / (price * 1.002)  # leaves room for charges
        return max(0, int(min(by_risk, by_size, by_cash)))
