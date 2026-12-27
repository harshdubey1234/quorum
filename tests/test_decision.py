"""The decision rules, checked without any market data."""
from quorum.decision import decide

ALL = ["leadership", "dip", "breadth", "calm", "take_home"]


def votes(*values):
    return dict(zip(ALL, values, strict=True))


def test_strong_agreement_is_a_buy(config):
    assert decide(votes(0.9, 0.5, 0.4, 0.2, 0.6), held=False, config=config).action == "BUY"


def test_two_loud_votes_are_not_a_quorum(config):
    decision = decide(votes(1, 1, -0.1, -0.1, -0.1), held=False, config=config)
    assert decision.score >= config["decision"]["buy_score"] and decision.action == "STAY OUT"


def test_mixed_votes_stay_out(config):
    assert decide(votes(0.5, -0.5, 0.2, -0.2, 0.1), held=False, config=config).action == "STAY OUT"


def test_a_holding_survives_a_wobble_but_not_a_turn(config):
    assert decide(votes(-0.1, -0.1, -0.1, 0, 0), held=True, config=config).action == "HOLD"
    assert decide(votes(-0.6, -0.5, -0.4, -0.2, 0), held=True, config=config).action == "SELL"


def test_the_reason_names_the_strongest_push(config):
    reason = decide(votes(0.9, 0.1, 0.1, 0.1, 0.8), held=False, config=config).reason
    assert "leading the index" in reason and "taking more shares home" in reason
