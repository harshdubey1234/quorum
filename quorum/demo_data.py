"""Pack every day, vote and decision into demo/data.js, small enough to open from disk."""
import base64
import json

import numpy as np
import pandas as pd

from .data import load_sectors
from .seal import ROOT, check_seal

DEMO = ROOT / "demo"
ACTIONS = ["", "BUY", "SELL", "HOLD", "STAY OUT"]
LEDGER = ["symbol", "entry_date", "exit_date", "entry_price", "exit_price", "shares", "profit", "return", "days",
          "entry_reason", "exit_reason", "planned_risk"]


def pack(array: np.ndarray) -> str:
    return base64.b64encode(array.tobytes()).decode()


def plain(value):
    """Dates and numpy numbers as something JSON can hold."""
    return f"{value:%Y-%m-%d}" if isinstance(value, pd.Timestamp) else round(float(value), 5)


def ledger(result) -> list[dict]:
    """Every closed trade, then the positions still open on the last day."""
    still_open = [{"symbol": p.symbol, "entry_date": p.entry_date, "exit_date": None, "entry_price": p.entry_price,
                   "shares": p.shares, "entry_reason": p.reason, "planned_risk": p.planned_risk}
                  for p in result.open_positions]
    return result.trades[LEDGER].to_dict("records") + still_open


def decision_tables(runs: dict, dates: pd.DatetimeIndex, width: int, names: list[str]) -> dict:
    """Every evening's decisions as one small table per field, a row a day and a column a stock."""
    shape, clauses, blocked = (len(dates), width), [], []
    action, score, clause = np.zeros(shape, "u1"), np.zeros(shape, "<i2"), np.zeros(shape, "u1")
    votes = {name: np.zeros(shape, "i1") for name in names}
    for _, market, result, _ in runs.values():
        first, start = market.dates.get_loc(dates[0]), market.dates.get_loc(result.equity.index[0])
        for day, column, cast, decision in result.decisions:
            if day < start:
                continue  # the evening before a period starts belongs to the period before it
            cell, because = (day - first, column), decision.reason.split(": ", 1)[1]
            if because not in clauses:
                clauses.append(because)
            action[cell], score[cell] = ACTIONS.index(decision.action), round(decision.score * 1000)
            clause[cell] = clauses.index(because)
            for name, vote in cast.items():
                votes[name][cell] = round(vote * 100)
        blocked += [[int(day - first), int(column), why]
                    for (day, column), why in result.blocked.items() if day >= start]
    return {"clauses": clauses, "blocked": blocked, "action": pack(action), "score": pack(score),
            "clause": pack(clause), "votes": {name: pack(table) for name, table in votes.items()}}


def write_demo_data(runs: dict, summary: dict, saved: dict) -> None:
    config, market = runs["final"][0], runs["final"][1]
    first = market.dates.searchsorted(pd.Timestamp(config["periods"]["start"]))
    dates, symbols, sectors = market.dates[first:], list(market.close.columns), load_sectors()

    def series(name):
        joined = pd.concat([getattr(run[2], name) for run in runs.values()])
        return joined.reindex(dates).round(4).tolist()

    data = {
        "config": config, "symbols": symbols, "sectors": [sectors[name] for name in symbols],
        "dates": [f"{day:%Y-%m-%d}" for day in dates],
        "unseen_from": int(dates.searchsorted(runs["final"][2].equity.index[0])),
        "equity": series("equity"), "exposure": series("exposure"),
        "benchmark": pd.concat([run[3] for run in runs.values()]).reindex(dates).round(0).tolist(),
        "risk_events": [{"date": f"{e['date']:%Y-%m-%d}", "status": e["status"]}
                        for run in runs.values() for e in run[2].risk_events],
        "actions": ACTIONS, **decision_tables(runs, dates, len(symbols), list(config["weights"])),
        "close": pack(market.close.iloc[first:].fillna(0).to_numpy("<f4")),
        "trades": {period: ledger(run[2]) for period, run in runs.items()},
        "summary": summary, "evidence": saved, "seal": check_seal({}),
    }
    (DEMO / "data.js").write_text(f"window.QUORUM = {json.dumps(data, default=plain)};\n", encoding="utf-8")
