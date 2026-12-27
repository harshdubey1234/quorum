"""Quorum, from the command line.

  python run.py dev              backtest the development years (2020-2024)
  python run.py evidence         stress tests on the development years (about a minute)
  python run.py final            the final test on data the rules never saw (2025-2026)
  python run.py decide 2024-06-04   what the system thought of every stock that evening
  python run.py all              everything, then rebuild the report and the demo page (3 minutes)
"""
import argparse

import pandas as pd

from quorum import report
from quorum.backtest import Backtest
from quorum.config import load_config
from quorum.data import load_market, load_sectors
from quorum.factors import all_votes
from quorum.metrics import buy_and_hold, summarise, trade_stats
from quorum.seal import check_seal


def backtest(period: str, record: bool = False):
    """Run one period. The development run is handed a market with the later years cut off."""
    config, market = load_config(), load_market()
    development_end = pd.Timestamp(config["periods"]["development_end"])
    if period == "dev":
        market, start, end = market.until(development_end), config["periods"]["start"], development_end
    else:
        start, end = development_end + pd.Timedelta(days=1), market.dates[-1]
    result = Backtest(market, all_votes(market), load_sectors(), config, start, end).run(record)
    benchmark = buy_and_hold(market.index_open, market.index_close, start, end, config)
    return config, market, result, benchmark


def show(period: str) -> None:
    config, _, result, benchmark = backtest(period)
    capital = config["position"]["capital"]
    ours, index = summarise(result.equity, capital), summarise(benchmark, capital)
    trades = trade_stats(result.trades, config["position"]["risk_per_trade"])
    title = "Development years" if period == "dev" else "FINAL TEST on unseen data"
    print(f"\n{title}: {result.equity.index[0]:%d %b %Y} to {result.equity.index[-1]:%d %b %Y}")
    print(f"{'':22}{'Quorum':>10}{'Nifty 50':>10}")
    for label, key in [("Total return", "total_return"), ("Return per year", "annual_return"),
                       ("Largest drawdown", "max_drawdown")]:
        print(f"{label:22}{ours[key]:>10.1%}{index[key]:>10.1%}")
    print(f"{'Sharpe ratio':22}{ours['sharpe']:>10.2f}{index['sharpe']:>10.2f}")
    print(f"{trades['trades']} closed trades, {trades['win_rate']:.0%} won, "
          f"average win {trades['average_win']:+.1%}, average loss {trades['average_loss']:+.1%}")
    if period == "final":
        seal = check_seal({key: round(float(ours[key]), 4) for key in ours} | {"trades": trades["trades"]})
        state = "intact: these are the rules that first saw this data" if seal["intact"] else (
            "BROKEN: rules changed since the first look, so this is no longer an unseen test")
        print(f"Seal {seal['rules']}, first opened {seal['first_opened']}. {state}.")


def show_decisions(date: str) -> None:
    period = "dev" if date <= load_config()["periods"]["development_end"] else "final"
    _, market, result, _ = backtest(period, record=True)
    rows = [(decision.score, market.close.columns[column], decision, result.blocked.get((day, column)))
            for day, column, _, decision in result.decisions if market.dates[day] == pd.Timestamp(date)]
    if not rows:
        raise SystemExit(f"{date} is not a trading day in the tested years.")
    for _, symbol, decision, blocked in sorted(rows, key=lambda row: -row[0]):
        print(f"{symbol:12}{decision.action:10}{decision.reason}{f' NOT BOUGHT: {blocked}.' if blocked else ''}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["dev", "evidence", "final", "decide", "all"])
    parser.add_argument("date", nargs="?", help="YYYY-MM-DD, for decide")
    args = parser.parse_args()
    if args.command == "decide":
        show_decisions(args.date or "2024-06-04")
    if args.command in ("dev", "all"):
        show("dev")
    if args.command in ("evidence", "all"):
        report.gather_evidence()
    if args.command in ("final", "all"):
        show("final")
    if args.command == "all":
        report.gather_evidence("final")
        report.build(backtest)


if __name__ == "__main__":
    main()
