"""The risk desk by hand, and the portfolio limits on every day of a real run."""
from collections import Counter

import pandas as pd
import pytest

from quorum.data import load_sectors
from quorum.metrics import drawdowns, period_returns
from quorum.risk import RiskDesk


def test_position_size_by_hand(config):
    """1% of 10 lakh is 10,000 rupees. A stop 50 below a price of 1,000 costs 50 a share, plus charges."""
    desk, costs = RiskDesk(config), config["costs"]
    charges = 1000 * (costs["buy_rate"] + costs["sell_rate"] + costs["slippage"])
    assert desk.shares_to_buy(1000, 100, cash=1_000_000) == int(10_000 / (100 + charges))
    assert desk.shares_to_buy(1000, 1, cash=1_000_000) == 125  # a tight stop meets the 12.5% cap instead
    assert desk.shares_to_buy(1000, 100, cash=5_000) == 4      # and it never spends cash it does not have


@pytest.mark.parametrize("equity, scale, status", [
    (990_000, 1.0, "normal"),
    (940_000, 0.0, "no new buys: monthly loss limit"),
    (790_000, 0.0, "halted: overall loss limit"),
])
def test_each_loss_limit_answers(config, equity, scale, status):
    desk = RiskDesk(config)
    desk.close_of_day(pd.Timestamp("2024-01-01"), equity)
    assert (desk.risk_scale, desk.status) == (scale, status)


def test_risk_halves_in_a_slow_drawdown_and_comes_back(config):
    desk = RiskDesk(config)
    for month, equity in enumerate([960_000, 925_000, 890_000], start=1):
        desk.close_of_day(pd.Timestamp(2024, month, 1), equity)
    assert desk.risk_scale == 0.5
    desk.close_of_day(pd.Timestamp(2024, 4, 1), 950_000)
    assert desk.risk_scale == 1.0


def test_a_halt_is_final(config):
    desk = RiskDesk(config)
    desk.close_of_day(pd.Timestamp("2024-01-01"), 790_000)
    desk.close_of_day(pd.Timestamp("2024-06-01"), 1_200_000)
    assert desk.halted and desk.risk_scale == 0


def test_never_more_than_eight_stocks_or_two_in_a_sector(run, market, config):
    result, sectors, rules = run(), load_sectors(), config["position"]
    spells = [(t.symbol, t.entry_date, t.exit_date) for t in result.trades.itertuples()]
    spells += [(p.symbol, p.entry_date, pd.Timestamp.max) for p in result.open_positions]
    for day in result.equity.index:
        held = [symbol for symbol, bought, sold in spells if bought <= day < sold]
        assert len(held) <= rules["max_positions"]
        assert max(Counter(sectors[symbol] for symbol in held).values(), default=0) <= rules["max_per_sector"]


def test_drawdown_and_monthly_profit_by_hand():
    equity = pd.Series([110.0, 99.0, 121.0], index=pd.to_datetime(["2024-01-31", "2024-02-29", "2024-03-29"]))
    assert drawdowns(equity, 100).tolist() == pytest.approx([0, -0.1, 0])
    assert period_returns(equity, 100, "ME").tolist() == pytest.approx([0.1, -0.1, 121 / 99 - 1])
