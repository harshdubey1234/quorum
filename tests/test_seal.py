"""The seal must notice any change to a rule, and must never be rewritten."""
import json

import pytest

from quorum import seal


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    """A copy with one rule file, so no test can touch the real seal."""
    (tmp_path / "rule.txt").write_text("buy above 0.25", encoding="utf-8")
    monkeypatch.setattr(seal, "ROOT", tmp_path)
    monkeypatch.setattr(seal, "SEAL_PATH", tmp_path / "seal.json")
    monkeypatch.setattr(seal, "RULES", ["rule.txt"])
    return tmp_path


def test_the_first_look_is_recorded_and_stays_intact(sandbox):
    first = seal.check_seal({"trades": 101})
    again = seal.check_seal({"trades": 999})
    assert first["intact"] and again["intact"]
    assert again["result"] == {"trades": 101}  # a later run cannot replace the first result


def test_changing_a_rule_breaks_the_seal_without_rewriting_it(sandbox):
    before = seal.check_seal({})
    (sandbox / "rule.txt").write_text("buy above 0.24", encoding="utf-8")
    after = seal.check_seal({})
    assert not after["intact"] and after["first_opened"] == before["first_opened"]


def test_the_rules_in_this_project_are_the_ones_that_saw_the_unseen_data():
    recorded = json.loads(seal.SEAL_PATH.read_text(encoding="utf-8"))
    assert recorded["rules"] == seal.fingerprint()
