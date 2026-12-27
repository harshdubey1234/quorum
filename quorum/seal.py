"""Keep the final test honest: record exactly which rules first saw the unseen data."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEAL_PATH = ROOT / "reports" / "final_test_seal.json"
RULES = ["config.toml", "quorum/factors.py", "quorum/decision.py", "quorum/risk.py", "quorum/backtest.py"]


def fingerprint() -> str:
    """A short code that changes if any rule changes."""
    text = "".join((ROOT / name).read_text(encoding="utf-8") for name in RULES)
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def check_seal(headline: dict) -> dict:
    """The first final test writes the seal. Later runs are compared with it."""
    if not SEAL_PATH.exists():
        seal = {"rules": fingerprint(), "first_opened": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "result": headline}
        SEAL_PATH.write_text(json.dumps(seal, indent=2), encoding="utf-8")
    seal = json.loads(SEAL_PATH.read_text(encoding="utf-8"))
    return {**seal, "intact": seal["rules"] == fingerprint()}
