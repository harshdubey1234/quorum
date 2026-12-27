import copy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from quorum.backtest import Backtest  # noqa: E402
from quorum.config import load_config  # noqa: E402
from quorum.data import load_market, load_sectors  # noqa: E402
from quorum.factors import all_votes  # noqa: E402


@pytest.fixture(scope="session")
def config():
    return load_config()


@pytest.fixture(scope="session")
def market(config):
    """Development years only: tests never look at the final-test data."""
    return load_market().until(config["periods"]["development_end"])


@pytest.fixture(scope="session")
def votes(market):
    return all_votes(market)


@pytest.fixture
def run(market, votes, config):
    """Run a backtest, optionally with changed settings: run(limits={"max_drawdown": 0.1})."""
    def _run(end="2024-12-31", on=market, using=votes, record=False, **changes):
        changed = copy.deepcopy(config)
        for section, values in changes.items():
            changed[section].update(values)
        return Backtest(on, using, load_sectors(), changed, "2020-01-01", end).run(record)
    return _run
