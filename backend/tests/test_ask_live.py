"""Ask Signal against the real AI model on Amazon Bedrock (costs a fraction of a cent per run).

Skipped unless you switch it on:
    $env:SIGNAL_LIVE_TESTS = "1"; uv run python -m pytest tests/test_ask_live.py -q
"""
import os

import pytest

from signal_api.ask import ask
from tests.scenarios import SCENARIO_QUESTIONS, expected

pytestmark = pytest.mark.skipif(os.environ.get("SIGNAL_LIVE_TESTS") != "1", reason="set SIGNAL_LIVE_TESTS=1 to call Bedrock")


@pytest.mark.parametrize("sc", sorted(SCENARIO_QUESTIONS))
def test_scenario_with_ai(con, reference_snapshot, sc):
    r = ask(con, SCENARIO_QUESTIONS[sc])
    exp = expected(reference_snapshot, sc)
    text = " ".join(r["text"]).lower()
    assert r["mode"] == "ai", r["notes"]
    assert r["fact_check"]["passed"]
    assert exp["minutes"] in text
    assert exp["stop_id"] in {rid for s in r["sources"] for rid in s["records"]}


def test_unanswerable_with_ai(con):
    r = ask(con, "What was the electricity cost this week?")
    assert r["mode"] == "no_data"
