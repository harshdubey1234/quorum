"""Write everything a reader needs: the backtest report, the trade list and the demo page's data."""
import base64
import copy
import json

import numpy as np
import pandas as pd

from . import evidence, metrics
from .config import load_config
from .data import load_market
from .factors import all_votes
from .seal import ROOT, check_seal

REPORTS, DEMO = ROOT / "reports", ROOT / "demo"
EVIDENCE_PATH = REPORTS / "evidence.json"
ACTIONS = ["", "BUY", "SELL", "HOLD", "STAY OUT"]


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
    write_report(summary, saved)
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


def write_report(summary: dict, saved: dict) -> None:
    """The submission's backtest report, as Markdown."""
    config, (dev, final) = load_config(), (summary["dev"], summary["final"])
    limits, seal = config["limits"], check_seal({})

    def table(header, rows):
        lines = [header, ["---"] + ["---:"] * (len(header) - 1), *rows]
        return "\n".join("| " + " | ".join(map(str, line)) + " |" for line in lines)

    def percent(value):
        return f"{value:+.1%}"

    def versus(key, form=percent):
        return [form(part[side][key]) for part in (dev, final) for side in ("ours", "index")]

    headline = table(["", "Quorum 2020-24", "Nifty 50", "Quorum 2025-26 (unseen)", "Nifty 50"], [
        ["Total return", *versus("total_return")], ["Return per year", *versus("annual_return")],
        ["Largest drawdown", *versus("max_drawdown")], ["Sharpe ratio", *versus("sharpe", "{:.2f}".format)],
        ["Worst day", *versus("worst_day")]])
    trading = table(["", "2020-24", "2025-26 (unseen)"], [
        [name, *(form(part["trades"][key]) for part in (dev, final))] for name, key, form in [
            ("Closed trades", "trades", str), ("Win rate", "win_rate", "{:.0%}".format),
            ("Average win", "average_win", percent), ("Average loss", "average_loss", percent),
            ("Profit factor", "profit_factor", "{:.2f}".format), ("Average days held", "average_days", "{:.0f}".format)]
    ] + [["Trades that gained over 20%", *(f"{part['big_winners']:.0%}" for part in (dev, final))],
         ["Average share of account invested", *(f"{part['exposure']:.0%}" for part in (dev, final))]])
    targets = table(["Target or limit", "Set at", "2020-24", "2025-26 (unseen)"], [
        ["Average month", percent(limits["monthly_target"]),
         *(percent(part["targets"]["average_month"]) for part in (dev, final))],
        ["Months on target", "yardstick",
         *(f"{part['targets']['months_on_target']} of {part['targets']['months']}" for part in (dev, final))],
        ["Worst single trade, share of account", percent(-config["position"]["risk_per_trade"]),
         *(f"{part['targets']['worst_trade']:+.2%}" for part in (dev, final))],
        ["Trades past that limit", "0", *(part["trades"]["trades_over_risk_limit"] for part in (dev, final))],
        ["Worst month (new buys stop at the limit)", percent(-limits["monthly_loss"]),
         *(percent(part["targets"]["worst_month"]) for part in (dev, final))],
        ["Largest drawdown", percent(-limits["max_drawdown"]),
         *(percent(part["targets"]["worst_drawdown"]) for part in (dev, final))]])
    factors = table(["Return per year without...", "2020-24", "2025-26 (unseen)"], [
        ["(nothing removed)", *(percent(saved[p]["full"]["annual_return"]) for p in ("dev", "final"))],
        *([name, *(percent(saved[p]["without"][name]["annual_return"]) for p in ("dev", "final"))]
          for name in config["weights"])])
    costs = table(["Trading costs", "2020-24", "2025-26 (unseen)"], [
        [f"{times}x", *(percent(saved[p]["costs"][times]["annual_return"]) for p in ("dev", "final"))]
        for times in saved["dev"]["costs"]])
    periods = "\n\n".join(table([title, "Quorum", "Nifty 50"], [
        [name, *map(percent, pair)] for part in (dev, final) for name, pair in part["periods"][key].items()])
        for key, title in [("years", "Year"), ("quarters", "Quarter")])

    def luck(period):
        runs = np.array(saved[period]["luck"])
        return f"{(runs < saved[period]['full']['annual_return']).mean():.0%} of {len(runs)}"

    def nearby(period):
        runs = [run["annual_return"] for run in saved[period]["nearby"]]
        return f"{percent(min(runs))} to {percent(max(runs))} a year (middle {percent(np.median(runs))})"

    text = f"""# Backtest report

*Generated by `python run.py all`. Do not edit by hand.*

**Result: the system beat the Nifty 50 on the years it was built on and lost to it on the years it had
never seen.** We report the second number as the real one.

{headline}

Development: {dev['from']} to {dev['to']}. Final test: {final['from']} to {final['to']}, with a fresh account.
Neither side includes dividends. Idle cash earns nothing. Index returns pay one round of buying costs.

The final test was opened once, at {seal['first_opened']} (UTC), with rules `{seal['rules']}`.
Seal intact: **{'yes' if seal['intact'] else 'NO, rules changed since'}**.

## Trades

{trading}

## Against our own targets and limits

{targets}

Every trade past the 1% limit is a stock that opened below its stop. A stop cannot protect against that.

## Did each factor help?

Each row removes one factor and shares its weight among the other four.

{factors}

## Stress tests

- **Luck.** We gave each stock's votes to a random other stock. The real system beat {luck('dev')} such blind
  versions in 2020-24 and {luck('final')} in 2025-26.
- **Nearby settings.** 25 buy/sell thresholds around ours made {nearby('dev')} in 2020-24 and {nearby('final')}
  in 2025-26. None of them would have saved the final test.
- **Likely range.** Reshuffling the months gives a 95% range of {percent(dev['likely_range'][0])} to
  {percent(dev['likely_range'][1])} a year for 2020-24 and {percent(final['likely_range'][0])} to
  {percent(final['likely_range'][1])} for 2025-26.
- **Pausing at the monthly target** gave {percent(saved['dev']['pause_at_target']['annual_return'])} a year in 2020-24
  against {percent(saved['dev']['full']['annual_return'])} without the pause, so the pause stays off.

{costs}

The 2025-26 stress tests were run after the seal was opened. They explain the result. They changed no rule.

## Profit by period

{periods}
"""
    (REPORTS / "backtest_report.md").write_text(text, encoding="utf-8")


def write_demo_data(runs: dict, summary: dict, saved: dict) -> None:
    """Pack every day, vote and decision into demo/data.js, small enough to open from disk."""
    config, market = runs["final"][0], runs["final"][1]
    first = market.dates.searchsorted(pd.Timestamp(config["periods"]["start"]))
    dates, symbols = market.dates[first:], list(market.close.columns)
    shape = (len(dates), len(symbols))
    action, score, clause = np.zeros(shape, "u1"), np.zeros(shape, "<i2"), np.zeros(shape, "u1")
    votes = {name: np.zeros(shape, "i1") for name in config["weights"]}
    clauses, blocked = [], []
    for _, _, result, _ in runs.values():
        start = market.dates.get_loc(result.equity.index[0])
        for day, column, cast, decision in result.decisions:
            if day < start:
                continue  # the evening before a period starts belongs to the period before it
            cell = day - first, column
            because = decision.reason.split(": ", 1)[1]
            if because not in clauses:
                clauses.append(because)
            action[cell], score[cell] = ACTIONS.index(decision.action), round(decision.score * 1000)
            clause[cell] = clauses.index(because)
            for name, vote in cast.items():
                votes[name][cell] = round(vote * 100)
        blocked += [[int(day - first), int(column), why]
                    for (day, column), why in result.blocked.items() if day >= start]

    def pack(array):
        return base64.b64encode(array.tobytes()).decode()

    def series(name):
        joined = pd.concat([getattr(run[2], name) for run in runs.values()])
        return joined.reindex(dates).round(4).tolist()

    def ledger(run):
        columns = ["symbol", "entry_date", "exit_date", "entry_price", "exit_price", "shares", "profit", "return",
                   "days", "entry_reason", "exit_reason", "planned_risk"]
        rows = run[2].trades[columns].to_dict("records")
        rows += [{"symbol": p.symbol, "entry_date": p.entry_date, "exit_date": None, "entry_price": p.entry_price,
                  "shares": p.shares, "entry_reason": p.reason, "planned_risk": p.planned_risk}
                 for p in run[2].open_positions]
        return rows

    data = {
        "config": config, "symbols": symbols, "dates": [f"{day:%Y-%m-%d}" for day in dates],
        "unseen_from": int(dates.searchsorted(runs["final"][2].equity.index[0])),
        "equity": series("equity"), "exposure": series("exposure"),
        "benchmark": pd.concat([run[3] for run in runs.values()]).reindex(dates).round(0).tolist(),
        "risk_events": [{"date": f"{e['date']:%Y-%m-%d}", "status": e["status"]}
                        for run in runs.values() for e in run[2].risk_events],
        "actions": ACTIONS, "clauses": clauses, "blocked": blocked,
        "action": pack(action), "score": pack(score), "clause": pack(clause),
        "votes": {name: pack(table) for name, table in votes.items()},
        "close": pack(market.close.iloc[first:].fillna(0).to_numpy("<f4")),
        "trades": {period: ledger(run) for period, run in runs.items()},
        "summary": summary, "evidence": saved, "seal": check_seal({}),
    }

    def plain(value):
        return f"{value:%Y-%m-%d}" if isinstance(value, pd.Timestamp) else round(float(value), 5)

    (DEMO / "data.js").write_text(f"window.QUORUM = {json.dumps(data, default=plain)};\n", encoding="utf-8")
