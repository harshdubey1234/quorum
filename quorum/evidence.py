"""Try to prove the system wrong. Each test works on whichever years it is handed.

The rules were settled on the development years alone. Runs on the unseen years, and drop_each_limit on both, came
after the seal was opened. They explain the result and changed no rule.
"""
import copy
import os
from concurrent.futures import ProcessPoolExecutor
from functools import partial

import numpy as np

from .backtest import Backtest
from .data import Market, load_sectors
from .metrics import summarise


def with_changes(config: dict, changes: dict) -> dict:
    changed = copy.deepcopy(config)
    for section, values in changes.items():
        changed[section].update(values)
    return changed


def score_run(market: Market, votes: dict, config: dict, changes: dict | None = None) -> dict:
    """Backtest one variation over the market's whole tradable span and return its headline numbers."""
    config = with_changes(config, changes or {})
    capital, start = config["position"]["capital"], config["periods"]["start"]
    result = Backtest(market, votes, load_sectors(), config, start, market.dates[-1]).run()
    return {**summarise(result.equity, capital), "trades": len(result.trades),
            "halted": any(event["status"].startswith("halted") for event in result.risk_events)}


def drop_each_factor(market: Market, votes: dict, config: dict) -> dict:
    """Did each factor help? Remove it, share its weight among the other four, compare."""
    names, results = list(config["weights"]), {}
    for dropped in names:
        weights = {name: 0.0 if name == dropped else 1 / (len(names) - 1) for name in names}
        results[dropped] = score_run(market, votes, config, {"weights": weights})
    return results


def drop_each_limit(market: Market, votes: dict, config: dict) -> dict:
    """Did each risk rule earn its place? Switch one off, keep the rest, compare."""
    switched_off = {
        "sizing_by_risk": {"position": {"risk_per_trade": 1.0}},  # only the 12.5% cap is left
        "sector_cap": {"position": {"max_per_sector": config["position"]["max_positions"]}},
        "half_risk": {"limits": {"half_risk_drawdown": 1.0}},
        "monthly_brake": {"limits": {"monthly_loss": 1.0}},
    }
    return {rule: score_run(market, votes, config, changes) for rule, changes in switched_off.items()}


def try_nearby_settings(market: Market, votes: dict, config: dict) -> list[dict]:
    """A real edge survives small changes. A lucky setting does not."""
    grid = []
    for buy in (0.15, 0.20, 0.25, 0.30, 0.35):
        for sell in (-0.10, -0.15, -0.20, -0.25, -0.30):
            run = score_run(market, votes, config, {"decision": {"buy_score": buy, "sell_score": sell}})
            grid.append({"buy_score": buy, "sell_score": sell, **run})
    return grid


def raise_costs(market: Market, votes: dict, config: dict) -> dict:
    """What if trading costs were two, three or five times higher?"""
    return {
        times: score_run(market, votes, config, {"costs": {k: v * times for k, v in config["costs"].items()}})
        for times in (0, 1, 2, 3, 5)
    }


def shuffled_run(market: Market, votes: dict, config: dict, seed: int) -> float:
    """Give each stock's votes to a random other stock. Same days, same rules, no stock insight."""
    order = np.random.default_rng(seed).permutation(len(market.close.columns))
    shuffled = {}
    for name, table in votes.items():
        mixed = table.iloc[:, order].set_axis(table.columns, axis=1)
        shuffled[name] = mixed.fillna(0).where(market.member)
    return score_run(market, shuffled, config)["annual_return"]


def against_luck(market: Market, votes: dict, config: dict, runs: int = 300) -> list[float]:
    """The yearly returns of many versions of the system that pick stocks blindly."""
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # each worker needs one thread, and memory for no more
    with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        return list(pool.map(partial(shuffled_run, market, votes, config), range(runs), chunksize=10))
