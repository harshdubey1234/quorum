"""Rebuild data/ from the public sources. You do NOT need this to run the project.

Sources (clone them side by side into one folder, then pass that folder):
  eod2_data  github.com/BennyThadikaran/eod2_data            NSE daily prices, delivery, indices, VIX
  bhav       github.com/chartiny/nse-sec-bhavdata-full       raw NSE bhavcopy files (HDFC Ltd + cross-check)
  nifty-indices-datasets  github.com/vishalvx/nifty-indices-datasets   index membership to Aug 2025

Usage: python scripts/build_dataset.py <folder>
"""
import glob
import sys
from pathlib import Path

import pandas as pd

OUT = Path(__file__).resolve().parent.parent / "data"
START = "2018-09-01"  # gives the slow factors a year of history before trading starts

# Old index tickers -> the ticker the company trades under today.
RENAMED = {"BAJAJAUTO": "BAJAJ-AUTO", "INFRATEL": "INDUSTOWER", "LTIM": "LTM", "TATAMOTORS": "TMPV"}

# Index changes after the membership source ends, from NSE Indices press releases
# dated 22-Aug-2025 and 10-Aug-2026 (the 23-Feb-2026 review changed nothing).
LATER_CHANGES = [
    ("2025-09-30", ["INDIGO", "MAXHEALTH"], ["HEROMOTOCO", "INDUSINDBK"]),
    ("2026-09-30", ["BSE"], ["WIPRO"]),
]

# Demergers: the parent's price drops because a business left, not because holders lost money.
# History is scaled by (ex-date open / previous close) so the drop is not mistaken for a crash.
DEMERGERS = {"RELIANCE": "2023-07-20", "ITC": "2025-01-06", "TMPV": "2025-10-14", "HINDUNILVR": "2025-12-05"}


def build_membership(raw: Path) -> pd.DataFrame:
    monthly = pd.read_csv(raw / "nifty-indices-datasets/datasets/nifty50_weights.csv", index_col=0)
    monthly = monthly.loc["2019-09-01":].rename(columns=RENAMED)
    open_since, rows, previous = {}, [], set()

    def change(date, joins, leaves):
        for symbol in joins:
            open_since[symbol] = date
        for symbol in leaves:
            rows.append((symbol, open_since.pop(symbol), date))

    for date, row in monthly.iterrows():
        # HDFC Ltd's last trading day was 12-Jul-2023; the source rounds this to 1-Jul.
        date = "2023-07-13" if date == "2023-07-01" else date
        current = set(row.index[row > 0])
        change(date, sorted(current - previous), sorted(previous - current))
        previous = current
    for date, joins, leaves in LATER_CHANGES:
        change(date, joins, leaves)
    rows += [(symbol, since, "") for symbol, since in open_since.items()]
    return pd.DataFrame(rows, columns=["symbol", "joined", "left"]).sort_values(["symbol", "joined"])


def load_archive(raw: Path) -> pd.DataFrame:
    """Raw NSE files: unadjusted, 2020 onwards."""
    frames = []
    for path in sorted(glob.glob(str(raw / "bhav/20*/*.csv"))):
        with open(path, errors="ignore") as handle:
            if not handle.readline().startswith("SYMBOL"):
                continue  # NSE serves an error page, not a file, on closed days
        day = pd.read_csv(path, skipinitialspace=True)
        day.columns = day.columns.str.strip()
        frames.append(day[day["SERIES"].astype(str).str.strip() == "EQ"])
    archive = pd.concat(frames)
    archive["date"] = pd.to_datetime(archive["DATE1"].str.strip(), format="%d-%b-%Y").dt.strftime("%Y-%m-%d")
    names = {"SYMBOL": "symbol", "OPEN_PRICE": "open", "HIGH_PRICE": "high", "LOW_PRICE": "low",
             "CLOSE_PRICE": "close", "TTL_TRD_QNTY": "volume", "DELIV_QTY": "delivered"}
    return archive.rename(columns=names)[["date", *names.values()]].drop_duplicates(["date", "symbol"])


def load_stock(raw: Path, symbol: str) -> pd.DataFrame:
    frame = pd.read_csv(raw / f"eod2_data/daily/{symbol.lower()}.csv")
    frame = frame.rename(columns=str.lower).rename(columns={"dlv_qty": "delivered"})
    frame = frame[frame["date"] >= START].drop_duplicates("date")
    if symbol in DEMERGERS:
        ex_date = DEMERGERS[symbol]
        before = frame["date"] < ex_date
        ratio = frame.loc[~before, "open"].iloc[0] / frame.loc[before, "close"].iloc[-1]
        frame.loc[before, ["open", "high", "low", "close"]] *= ratio
        print(f"  demerger {symbol} {ex_date}: history scaled by {ratio:.4f}")
    return frame.assign(symbol=symbol)[["date", "symbol", "open", "high", "low", "close", "volume", "delivered"]]


def repair_delivery(prices: pd.DataFrame, archive: pd.DataFrame) -> pd.DataFrame:
    """Trust the raw NSE file for delivery counts.

    The packaged source holds wrong delivery figures on 2021-11-04 and 2022-11-15 (up to 19x too
    large). Anything still impossible afterwards (more delivered than traded) is blanked.
    """
    raw = archive[["date", "symbol", "delivered"]].rename(columns={"delivered": "raw"})
    merged = prices.merge(raw, on=["date", "symbol"], how="left")
    official = pd.to_numeric(merged.pop("raw"), errors="coerce")
    repaired = (official.notna() & (official != merged["delivered"])).sum()
    merged["delivered"] = official.fillna(pd.to_numeric(merged["delivered"], errors="coerce"))
    impossible = merged["delivered"] > merged["volume"]
    merged.loc[impossible, "delivered"] = float("nan")
    print(f"  delivery: {repaired} rows repaired from raw NSE files, {impossible.sum()} impossible rows blanked")
    return merged


def cross_check(prices: pd.DataFrame, archive: pd.DataFrame) -> None:
    """Daily returns should agree between the two sources; adjustments only move levels."""
    both = prices.merge(archive, on=["date", "symbol"], suffixes=("", "_raw")).sort_values(["symbol", "date"])
    returns = both.groupby("symbol")["close"].pct_change()
    raw_returns = both.groupby("symbol")["close_raw"].pct_change()
    different = (returns - raw_returns).abs() > 0.002
    print(f"  cross-check on {len(both):,} rows: {1 - different.mean():.3%} of daily returns agree. The rest:")
    print(both.assign(a=returns, b=raw_returns)[different][["date", "symbol", "a", "b"]].to_string(index=False))


def main(raw: Path) -> None:
    membership = build_membership(raw)
    membership.to_csv(OUT / "membership.csv", index=False)
    archive = load_archive(raw)
    symbols = sorted(set(membership["symbol"]) - {"HDFC"})
    hdfc = archive[(archive["symbol"] == "HDFC") & (archive["date"] < "2023-07-13")]
    prices = pd.concat([load_stock(raw, s) for s in symbols] + [hdfc])
    calendar = pd.read_csv(raw / "eod2_data/daily/nifty 50.csv").rename(columns=str.lower)
    calendar = calendar[calendar["date"] >= START]
    prices = prices[prices["date"].isin(calendar["date"])].sort_values(["date", "symbol"])
    prices = repair_delivery(prices, archive)
    prices.round(2).to_csv(OUT / "prices.csv.gz", index=False)
    vix = pd.read_csv(raw / "eod2_data/daily/india vix.csv").rename(columns=str.lower)[["date", "close"]]
    market = calendar[["date", "open", "close"]].merge(vix.rename(columns={"close": "vix"}), on="date", how="left")
    market.to_csv(OUT / "market.csv", index=False)
    print(f"  {len(symbols) + 1} stocks, {len(prices):,} rows, {market.date.iloc[0]} to {market.date.iloc[-1]}, "
          f"VIX missing on {market.vix.isna().sum()} days")
    cross_check(prices, archive)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
