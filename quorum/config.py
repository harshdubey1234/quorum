"""Read config.toml."""
import tomllib
from pathlib import Path

CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.toml"


def load_config(path: Path = CONFIG_PATH) -> dict:
    # utf-8-sig skips the invisible mark some Windows editors put at the start of a file
    config = tomllib.loads(path.read_text(encoding="utf-8-sig"))
    total = sum(config["weights"].values())
    if abs(total - 1) > 1e-9:
        raise ValueError(f"factor weights must add up to 1, got {total}")
    return config
