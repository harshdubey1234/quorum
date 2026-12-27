"""The accounting must add up to the rupee, and every limit must bite."""
import pytest

from quorum.metrics import drawdowns


def test_cash_and_trades_explain_the_whole_account(run, market, config):
    result = run()
    capital = config["position"]["capital"]
    last = market.close.ffill().iloc[-1]
    unrealised = sum(p.shares * last[p.symbol] - p.cost for p in result.open_positions)
    assert result.equity.iloc[-1] == pytest.approx(capital + result.trades["profit"].sum() + unrealised, abs=0.01)


def test_one_trade_by_hand(run, config):
    trade, costs = run().trades.iloc[0], config["costs"]
    paid = trade.shares * trade.entry_price * (1 + costs["buy_rate"])
    received = trade.shares * trade.exit_price * (1 - costs["sell_rate"]) - costs["sell_fee"]
    assert trade.profit == pytest.approx(received - paid)


def test_costs_make_results_worse(run):
    free = run(costs={"buy_rate": 0, "sell_rate": 0, "sell_fee": 0, "slippage": 0})
    assert free.equity.iloc[-1] > run().equity.iloc[-1]


def test_a_stopped_trade_loses_at_most_its_budget_unless_the_price_gapped(run, market, config):
    """A stop cannot protect against an open below it, so gaps are the only allowed excuse."""
    stops = run().trades.query("exit_reason == 'Stop-loss hit.'")
    assert len(stops) > 20
    for trade in stops.itertuples():
        stop = trade.entry_price - trade.planned_risk / trade.shares
        if market.open.loc[trade.exit_date, trade.symbol] > stop:
            assert -trade.profit <= config["position"]["risk_per_trade"] * trade.account + 20


def test_never_borrows_and_never_exceeds_position_caps(run, config):
    result = run()
    assert result.exposure.max() <= 1
    assert (result.trades["shares"] * result.trades["entry_price"]
            <= result.trades["account"] * config["position"]["max_position"] * 1.001).all()


def test_overall_loss_limit_sells_everything_and_stays_out(run, config):
    result = run(limits={"max_drawdown": 0.06})
    halt = next(e["date"] for e in result.risk_events if e["status"].startswith("halted"))
    after = result.exposure.loc[halt:].iloc[2:]
    assert (after == 0).all() and not result.open_positions
    assert drawdowns(result.equity, config["position"]["capital"]).min() > -0.12
