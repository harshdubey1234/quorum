"""The decision engine: five votes in; BUY, SELL, HOLD or STAY OUT and a plain reason out."""
from typing import NamedTuple

LABELS = {
    "leadership": ("leading the index over six months", "lagging the index over six months"),
    "dip": ("cheaper than a week ago versus peers", "already ran up this week versus peers"),
    "breadth": ("most index stocks are in uptrends", "most index stocks are in downtrends"),
    "calm": ("market fear is fading", "market fear is building"),
    "take_home": ("buyers are taking more shares home than usual", "fewer shares are being taken home than usual"),
}


class Decision(NamedTuple):
    action: str   # BUY, SELL, HOLD or STAY OUT
    score: float  # weighted vote, -1 to +1
    in_favour: int
    reason: str


def decide(votes: dict[str, float], held: bool, config: dict) -> Decision:
    """Weigh one stock's votes. This is the only place a trade can start."""
    weights, rules = config["weights"], config["decision"]
    score = sum(weights[name] * votes[name] for name in weights)
    in_favour = sum(votes[name] > 0 for name in weights)

    if held:
        action = "SELL" if score <= rules["sell_score"] else "HOLD"
    elif score >= rules["buy_score"] and in_favour >= rules["quorum"]:
        action = "BUY"
    else:
        action = "STAY OUT"
    return Decision(action, score, in_favour, explain(action, votes, weights, score, in_favour))


def explain(action: str, votes: dict, weights: dict, score: float, in_favour: int) -> str:
    """Name the factors that pushed hardest towards the action taken."""
    towards = 1 if action in ("BUY", "HOLD") else -1
    pushes = sorted(weights, key=lambda name: -towards * weights[name] * votes[name])
    main = [name for name in pushes if votes[name] * towards > 0][:2]
    side = 0 if towards > 0 else 1
    because = " and ".join(LABELS[name][side] for name in main) or "the votes cancel out"
    return f"Score {score:+.2f}, {in_favour} of {len(weights)} in favour: {because}."
