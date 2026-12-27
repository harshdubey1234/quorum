"""Turn a backtest result into the numbers people ask about."""
import numpy as np
import pandas as pd

TRADING_DAYS = 248  # NSE average per year


def summarise(equity: pd.Series, capital: float) -> dict:
    """Return, risk and drawdown of any daily value series, strategy or benchmark."""
    daily = equity.pct_change().fillna(equity.iloc[0] / capital - 1)
    years = len(equity) / TRADING_DAYS
    return {
        "total_return": equity.iloc[-1] / capital - 1,
        "annual_return": (equity.iloc[-1] / capital) ** (1 / years) - 1,
        "max_drawdown": drawdowns(equity, capital).min(),
        "sharpe": daily.mean() / daily.std() * np.sqrt(TRADING_DAYS),
        "worst_day": daily.min(),
    }


def drawdowns(equity: pd.Series, capital: float) -> pd.Series:
    return equity / equity.cummax().clip(lower=capital) - 1


def period_returns(equity: pd.Series, capital: float, frequency: str) -> pd.Series:
    """Profit by month ("ME"), quarter ("QE") or year ("YE")."""
    ends = equity.resample(frequency).last()
    return ends / ends.shift(fill_value=capital) - 1


def trade_stats(trades: pd.DataFrame, risk_limit: float) -> dict:
    wins, losses = trades[trades["profit"] > 0], trades[trades["profit"] <= 0]
    return {
        "trades": len(trades),
        "win_rate": len(wins) / len(trades),
        "average_win": wins["return"].mean(),
        "average_loss": losses["return"].mean(),
        "profit_factor": wins["profit"].sum() / -losses["profit"].sum(),
        "average_days": trades["days"].mean(),
        "worst_trade_of_account": (trades["profit"] / trades["account"]).min(),
        "trades_over_risk_limit": int((trades["profit"] / trades["account"] < -risk_limit).sum()),
    }


def against_targets(equity: pd.Series, trades: pd.DataFrame, config: dict) -> dict:
    """Did it do what we said it would?"""
    limits = config["limits"]
    months = period_returns(equity, config["position"]["capital"], "ME")
    return {
        "months": len(months),
        "months_on_target": int((months >= limits["monthly_target"]).sum()),
        "months_positive": int((months > 0).sum()),
        "average_month": months.mean(),
        "worst_month": months.min(),
        "worst_drawdown": drawdowns(equity, config["position"]["capital"]).min(),
        "worst_trade": (trades["profit"] / trades["account"]).min(),
    }


def buy_and_hold(index_open: pd.Series, index_close: pd.Series, start, end, config: dict) -> pd.Series:
    """The benchmark: put everything in the Nifty 50 on day one, pay costs once, wait."""
    costs = config["costs"]
    closes = index_close.loc[start:end]
    entry = index_open.loc[closes.index[0]] * (1 + costs["slippage"]) * (1 + costs["buy_rate"])
    return closes / entry * config["position"]["capital"]


def bootstrap_annual_return(monthly: pd.Series, samples: int = 5000, seed: int = 7) -> tuple[float, float]:
    """95% range for the yearly return if the same months had come in a different mix."""
    draws = np.random.default_rng(seed).choice(monthly.to_numpy(), (samples, len(monthly)))
    yearly = np.prod(1 + draws, axis=1) ** (12 / len(monthly)) - 1
    return tuple(np.percentile(yearly, [2.5, 97.5]))
