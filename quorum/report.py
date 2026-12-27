"""Run the stress tests and write the backtest report and the trade list."""
import copy
import json

import numpy as np
import pandas as pd

from . import evidence, metrics
from .config import load_config
from .data import load_market
from .demo_data import write_demo_data
from .factors import all_votes
from .seal import ROOT, check_seal

REPORTS = ROOT / "reports"
EVIDENCE_PATH = REPORTS / "evidence.json"
PERIODS = ("dev", "final")
WHY_CHOSEN = {
    "leadership": "Big investors buy slowly, so strength tends to last",
    "dip": "Stops the system chasing a stock on its best day",
    "breadth": "A wide advance is safer to join than a narrow one",
    "calm": "We expect better entries as fear fades than as it builds",
    "take_home": "Our own: buyers who keep their shares are owners, not day traders",
}
RISK_RULES = {
    "sizing_by_risk": "Position size set by the 1% risk budget",
    "sector_cap": "At most 2 stocks per sector",
    "half_risk": "Half risk once 10% below the peak",
    "monthly_brake": "No new buys after losing 5% in a month",
}


def gather_evidence(period: str = "dev") -> None:
    """Run every stress test on one period and save the numbers.

    On the unseen period this is a post-mortem: it explains the result and never feeds a rule.
    """
    config, market = copy.deepcopy(load_config()), load_market()
    development_end = pd.Timestamp(config["periods"]["development_end"])
    if period == "dev":
        market = market.until(development_end)
    else:
        config["periods"]["start"] = str(development_end.date() + pd.Timedelta(days=1))
    votes = all_votes(market)
    found = {
        "full": evidence.score_run(market, votes, config),
        "without": evidence.drop_each_factor(market, votes, config),
        "without_limit": evidence.drop_each_limit(market, votes, config),
        "nearby": evidence.try_nearby_settings(market, votes, config),
        "costs": evidence.raise_costs(market, votes, config),
        "pause_at_target": evidence.score_run(market, votes, config, {"limits": {"pause_at_target": True}}),
        "luck": evidence.against_luck(market, votes, config),
    }
    saved = json.loads(EVIDENCE_PATH.read_text(encoding="utf-8")) if EVIDENCE_PATH.exists() else {}
    saved[period] = found
    EVIDENCE_PATH.write_text(json.dumps(saved, indent=1, default=float), encoding="utf-8")

    ours = found["full"]["annual_return"]
    print(f"\nStress tests, {'development years' if period == 'dev' else 'post-mortem on the unseen years'}")
    print(f"  Full system: {ours:+.1%} a year")
    for name, run in found["without"].items():
        print(f"  Without {name:11} {run['annual_return']:+.1%} a year")
    nearby = [run["annual_return"] for run in found["nearby"]]
    print(f"  25 nearby settings: {min(nearby):+.1%} to {max(nearby):+.1%}, middle {np.median(nearby):+.1%}")
    print(f"  Beats {np.mean(np.array(found['luck']) < ours):.0%} of {len(found['luck'])} versions that pick blindly")


def build(backtest) -> None:
    """Rebuild reports/ and demo/data.js from fresh runs of both periods."""
    runs = {period: backtest(period, record=True) for period in ("dev", "final")}
    summary = {period: summarise_period(*run) for period, run in runs.items()}
    saved = json.loads(EVIDENCE_PATH.read_text(encoding="utf-8"))
    (REPORTS / "backtest_report.md").write_text(report_text(summary, saved), encoding="utf-8")
    trades = pd.concat([run[2].trades.assign(period=period) for period, run in runs.items()])
    trades.drop(columns="votes").to_csv(REPORTS / "trades.csv", index=False, float_format="%.4f")
    write_demo_data(runs, summary, saved)
    print("\nWrote reports/backtest_report.md, reports/trades.csv and demo/data.js. Open demo/index.html.")


def summarise_period(config, _market, result, benchmark) -> dict:
    capital, risk = config["position"]["capital"], config["position"]["risk_per_trade"]
    monthly = metrics.period_returns(result.equity, capital, "ME")
    return {
        "from": f"{result.equity.index[0]:%d %b %Y}", "to": f"{result.equity.index[-1]:%d %b %Y}",
        "ours": metrics.summarise(result.equity, capital),
        "index": metrics.summarise(benchmark, capital),
        "trades": metrics.trade_stats(result.trades, risk),
        "targets": metrics.against_targets(result.equity, result.trades, config),
        "likely_range": metrics.bootstrap_annual_return(monthly),
        "exposure": result.exposure.mean(),
        "big_winners": (result.trades["return"] > 0.20).mean(),
        "months": {f"{day:%Y-%m}": value for day, value in monthly.items()},
        "periods": {
            name: {label(day): [ours, theirs] for (day, ours), theirs in zip(
                metrics.period_returns(result.equity, capital, code).items(),
                metrics.period_returns(benchmark, capital, code), strict=True)}
            for name, code, label in [("quarters", "QE", lambda d: f"{d.year} Q{d.quarter}"),
                                      ("years", "YE", lambda d: f"{d.year}")]
        },
    }


def table(header: list, rows: list, words: int = 1) -> str:
    """A Markdown table. The first `words` columns hold text, the rest hold numbers."""
    lines = [header, ["---"] * words + ["---:"] * (len(header) - words), *rows]
    return "\n".join("| " + " | ".join(map(str, line)) + " |" for line in lines)


def percent(value: float, digits: int = 1) -> str:
    return f"{value:+.{digits}%}"


def headline_table(summary: dict) -> str:
    def row(name, key, form=percent):
        return [name, *(form(summary[p][side][key]) for p in PERIODS for side in ("ours", "index"))]

    return table(["", "Quorum 2020-24", "Nifty 50", "Quorum 2025-26 (unseen)", "Nifty 50"], [
        row("Total return", "total_return"), row("Return per year", "annual_return"),
        row("Largest drawdown", "max_drawdown"), row("Sharpe ratio", "sharpe", "{:.2f}".format),
        row("Worst day", "worst_day")])


def trades_table(summary: dict) -> str:
    def row(name, key, form):
        return [name, *(form(summary[p]["trades"][key]) for p in PERIODS)]

    return table(["", "2020-24", "2025-26 (unseen)"], [
        row("Closed trades", "trades", str), row("Win rate", "win_rate", "{:.0%}".format),
        row("Average win", "average_win", percent), row("Average loss", "average_loss", percent),
        row("Profit factor", "profit_factor", "{:.2f}".format),
        row("Average days held", "average_days", "{:.0f}".format),
        ["Trades that gained over 20%", *(f"{summary[p]['big_winners']:.0%}" for p in PERIODS)],
        ["Average share of account invested", *(f"{summary[p]['exposure']:.0%}" for p in PERIODS)]])


def targets_table(summary: dict, config: dict) -> str:
    """Each target beside what happened. Two decimals, so a near miss never looks like a hit."""
    limits, risk = config["limits"], config["position"]["risk_per_trade"]
    targets = [summary[p]["targets"] for p in PERIODS]

    def row(name, limit, key):
        cells = [f"{percent(t[key], 2)} {'met' if t[key] >= limit else '**missed**'}" for t in targets]
        return [name, percent(limit, 2), *cells]

    return table(["Target or limit", "Set at", "2020-24", "2025-26 (unseen)"], [
        row("Average month", limits["monthly_target"], "average_month"),
        ["Months on target", "yardstick", *(f"{t['months_on_target']} of {t['months']}" for t in targets)],
        row("Largest drawdown", -limits["max_drawdown"], "worst_drawdown"),
        row("Worst single trade, share of account", -risk, "worst_trade"),
        ["Trades past that limit", "0",
         *(f"{summary[p]['trades']['trades_over_risk_limit']} of {summary[p]['trades']['trades']}" for p in PERIODS)],
        ["Worst month (a brake on new buys, not a cap)", percent(-limits["monthly_loss"], 2),
         *(percent(t["worst_month"], 2) for t in targets)]])


def factors_table(saved: dict) -> str:
    """What removing each factor did. If the return fell without it, the factor helped."""
    def change(period, name):
        return saved[period]["without"][name]["annual_return"] - saved[period]["full"]["annual_return"]

    def verdict(points):
        return "little difference" if abs(points) < 0.006 else "helped" if points < 0 else "hurt"

    rows = [[name, why, *(f"{change(p, name) * 100:+.1f} points, {verdict(change(p, name))}" for p in PERIODS)]
            for name, why in WHY_CHOSEN.items()]
    return table(["Factor", "Why we chose it", "Without it, 2020-24", "Without it, 2025-26 (unseen)"], rows, words=2)


def risk_rules_table(saved: dict) -> str:
    def cells(run):
        return [percent(run["annual_return"]), percent(run["max_drawdown"])]

    header = ["Switched off", "Return per year, 2020-24", "Largest drawdown",
              "Return per year, 2025-26", "Largest drawdown"]
    return table(header, [
        ["(nothing: the real system)", *(cell for p in PERIODS for cell in cells(saved[p]["full"]))],
        *([text, *(cell for p in PERIODS for cell in cells(saved[p]["without_limit"][rule]))]
          for rule, text in RISK_RULES.items())])


def costs_table(saved: dict) -> str:
    return table(["Trading costs", "2020-24", "2025-26 (unseen)"], [
        [f"{times}x", *(percent(saved[p]["costs"][times]["annual_return"]) for p in PERIODS)]
        for times in saved["dev"]["costs"]])


def periods_table(summary: dict, key: str, title: str) -> str:
    return table([title, "Quorum", "Nifty 50"], [
        [name, *map(percent, pair)] for p in PERIODS for name, pair in summary[p]["periods"][key].items()])


def months_table(summary: dict, target: float) -> str:
    """Every month in percent, a year to a row. Bold months reached the target."""
    months = {name: value for p in PERIODS for name, value in summary[p]["months"].items()}

    def cell(year, month):
        value = months.get(f"{year}-{month:02}")
        return "" if value is None else f"**{value * 100:+.1f}**" if value >= target else f"{value * 100:+.1f}"

    years = sorted({name[:4] for name in months})
    names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return table(["Year", *names], [[year, *(cell(year, month) for month in range(1, 13))] for year in years])


def luck_line(saved: dict, period: str) -> str:
    runs = np.array(saved[period]["luck"])
    return f"{(runs < saved[period]['full']['annual_return']).mean():.0%} of {len(runs)}"


def nearby_line(saved: dict, period: str) -> str:
    runs = [run["annual_return"] for run in saved[period]["nearby"]]
    return f"{percent(min(runs))} to {percent(max(runs))} a year (middle {percent(np.median(runs))})"


def report_text(summary: dict, saved: dict) -> str:
    """The submission's backtest report, as Markdown."""
    config, seal, (dev, final) = load_config(), check_seal({}), (summary[p] for p in PERIODS)
    costs = config["costs"]
    charges, slippage = costs["buy_rate"] + costs["sell_rate"], 2 * costs["slippage"]
    return f"""# Backtest report

*Generated by `python run.py all`. Do not edit by hand.*

**Result: the system beat the Nifty 50 on the years it was built on and lost to it on the years it had
never seen.** We report the second number as the real one.

{headline_table(summary)}

Development: {dev['from']} to {dev['to']}. Final test: {final['from']} to {final['to']}, with a fresh account
of {config['position']['capital']:,} rupees. Neither side includes dividends. Idle cash earns nothing, and the Sharpe
ratio counts it that way. Index returns pay one round of buying costs.

The final test was opened once, at {seal['first_opened']} (UTC), with rules `{seal['rules']}`.
Seal intact: **{'yes' if seal['intact'] else 'NO, rules changed since'}**.

## Against our own targets and limits

{targets_table(summary, config)}

Every trade past the 1% limit is a stock that opened below its stop. A stop cannot protect against that.

## Trades

{trades_table(summary)}

Every trade is in `reports/trades.csv`, with the reason it was opened and the reason it was closed.

## Trading costs

One round trip pays {charges:.2%} in taxes and exchange charges and {slippage:.2%} in slippage, plus
{costs['sell_fee']} rupees per sale. **Brokerage is taken as zero**, which is what several Indian discount brokers charge for delivery trades.
A broker charging 0.1% each way would land between the 1x and 2x rows. Income and capital gains taxes are left out.

{costs_table(saved)}

## Did each factor help?

We removed one factor at a time and shared its weight among the other four. A minus means the return fell without it.

{factors_table(saved)}

## Did each risk rule help?

We switched off one rule at a time and kept the rest. The 20% overall limit never had to act. These runs were made
after the final test, to explain the result. They changed no rule.

{risk_rules_table(saved)}

## Stress tests

- **Luck.** We gave each stock's votes to a random other stock. The real system beat
  {luck_line(saved, 'dev')} such blind versions in 2020-24 and {luck_line(saved, 'final')} in 2025-26.
- **Nearby settings.** 25 buy/sell thresholds around ours made {nearby_line(saved, 'dev')} in 2020-24 and
  {nearby_line(saved, 'final')} in 2025-26. None of them would have saved the final test.
- **Likely range.** Reshuffling the months gives a 95% range of {percent(dev['likely_range'][0])} to
  {percent(dev['likely_range'][1])} a year for 2020-24 and {percent(final['likely_range'][0])} to
  {percent(final['likely_range'][1])} for 2025-26.
- **Pausing at the monthly target** gave {percent(saved['dev']['pause_at_target']['annual_return'])} a year in 2020-24
  against {percent(saved['dev']['full']['annual_return'])} without the pause, so the pause stays off.

The 2025-26 stress tests were run after the seal was opened. They explain the result. They changed no rule.

## Profit by period

{periods_table(summary, "years", "Year")}

{periods_table(summary, "quarters", "Quarter")}

Every month, in percent. Bold months reached the {config['limits']['monthly_target']:.1%} target.

{months_table(summary, config['limits']['monthly_target'])}
"""
