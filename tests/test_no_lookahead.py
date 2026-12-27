"""The most important tests: the system must not know the future."""
import numpy as np
import pandas as pd
import pytest

from quorum.factors import all_votes


@pytest.mark.parametrize("cut", ["2020-03-23", "2021-11-04", "2023-07-12"])
def test_votes_do_not_change_when_the_future_is_removed(market, votes, cut):
    without_future = all_votes(market.until(cut))
    for name, table in votes.items():
        pd.testing.assert_frame_equal(table.loc[:cut], without_future[name])


def test_trades_do_not_change_when_the_future_is_removed(market, run):
    cut = "2022-06-30"
    past = market.until(cut)
    full, short = run().trades, run(end=cut, on=past, using=all_votes(past)).trades
    closed_by_cut = full[full["exit_date"] <= cut].drop(columns="votes").reset_index(drop=True)
    pd.testing.assert_frame_equal(closed_by_cut, short.drop(columns="votes"))


def test_every_buy_was_decided_on_the_previous_close(run, market):
    result = run(record=True)
    bought_on = {(day, market.close.columns[col]) for day, col, _, d in result.decisions if d.action == "BUY"}
    for trade in result.trades.itertuples():
        entry_day = market.dates.get_loc(trade.entry_date)
        assert (entry_day - 1, trade.symbol) in bought_on


def test_only_index_members_are_bought(run, market):
    for trade in run().trades.itertuples():
        day_before = market.dates[market.dates.get_loc(trade.entry_date) - 1]
        assert market.member.loc[day_before, trade.symbol]


def test_votes_stay_between_minus_one_and_one(votes):
    for table in votes.values():
        assert np.nanmax(table.to_numpy()) <= 1 and np.nanmin(table.to_numpy()) >= -1
