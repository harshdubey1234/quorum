"""The settings file reads the same, whichever editor saved it."""
from quorum.config import CONFIG_PATH, load_config


def test_a_byte_order_mark_is_ignored(tmp_path):
    saved_with_mark = tmp_path / "config.toml"
    saved_with_mark.write_bytes(b"\xef\xbb\xbf" + CONFIG_PATH.read_bytes())
    assert load_config(saved_with_mark) == load_config()
