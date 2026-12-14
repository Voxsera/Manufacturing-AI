"""Ask Signal without the AI: routing, facts, sources, guard rails and the number check.

These run offline (no Bedrock calls, no cost). The same checks against a live model are in
test_ask_live.py.
"""
import pytest

from signal_api.ask import ask, factcheck
from signal_api.ask.router import Week, rule_route
from signal_api.ask.tools import TOOLS, run_tool
from signal_api.kpis import Scope
from tests.scenarios import SCENARIO_QUESTIONS, expected


def _all_text(r):
    return " ".join(r["text"]).replace("**", "")


def _record_ids(r):
    return {rid for s in r["sources"] for rid in s["records"]}


@pytest.mark.parametrize("sc", sorted(SCENARIO_QUESTIONS))
def test_scenario_answers(con, reference_snapshot, sc):
    r = ask(con, SCENARIO_QUESTIONS[sc], use_ai=False)
    exp = expected(reference_snapshot, sc)
    text = _all_text(r).lower()
    assert r["route"]["tool"] == "stop_event"
    assert exp["stop_id"] in _record_ids(r), "the stop record must be listed as a source"
    assert f"{exp['minutes']} minutes" in text
    for m in exp["must_mention"]:
        assert m in text, m
    assert any(w in text for w in exp["cause_words"]), exp["cause_words"]


def test_scenario_labels_are_never_used(con):
    for q in SCENARIO_QUESTIONS.values():
        r = ask(con, q, use_ai=False)
        assert not any(s["table"] == "07_Scenario_Notes" for s in r["sources"])
        assert "SC0" not in _all_text(r)


QUESTIONS = [
    ("What were the top causes of downtime this week?", "downtime_causes", {}),
    ("What was OEE for shift 2?", "kpi_summary", {"shift": 2}),
    ("What was the scrap rate for C05?", "quality", {"cell": "C05"}),
    ("How many units did C03 produce on Monday?", "output_vs_plan", {"cell": "C03", "date": "2026-08-31"}),
    ("What is our MTTR?", "maintenance", {}),
    ("Did any robot show early warning signs?", "early_warning", {}),
    ("Why did C05 stop on Friday?", "stop_event", {"cell": "C05", "date": "2026-09-04"}),
    ("Show me availability for cell 7 on 3 Sep", "kpi_summary", {"cell": "C07", "date": "2026-09-03"}),
]


@pytest.mark.parametrize("question, tool, params", QUESTIONS)
def test_routing(con, question, tool, params):
    route = rule_route(question, Week(con))
    assert route is not None and route.tool == tool
    for k, v in params.items():
        assert getattr(route, k) == v


def test_numbers_match_the_kpi_engine(con, reference_snapshot):
    r = ask(con, "What was OEE for shift 2?", use_ai=False)
    oee = reference_snapshot["plant"]["2"]["oee"]
    assert f"{oee * 100:.1f}%" in _all_text(r)


def test_several_stops_are_listed_not_guessed(con):
    r = ask(con, "Why did C05 stop on Friday?", use_ai=False)
    assert r["route"]["tool"] == "stop_event"
    assert "2 cell stops" in _all_text(r)
    assert {"Prod_Stoppages-00025", "Prod_Stoppages-00032"} <= _record_ids(r)


def test_no_production_is_said_plainly(con):
    r = ask(con, "What was OEE on Sunday?", use_ai=False)
    assert "No production was planned" in _all_text(r)


def test_unanswerable_question_gets_an_honest_reply(con):
    r = ask(con, "What was the electricity cost this week?", use_ai=False)
    assert r["mode"] == "no_data"
    assert "can't answer" in _all_text(r)
    assert r["sources"] == []


def test_every_fallback_answer_passes_its_own_number_check(con):
    """The template answers are the safety net, so they must never fail the check themselves."""
    week = Week(con)
    scopes = [Scope(), Scope(cell="C01"), Scope(shift=2), Scope(cell="C04", date="2026-09-02"),
              Scope(cell="C07", date="2026-09-03", shift=2), Scope(date="2026-09-06")]
    for tool in TOOLS:
        for scope in scopes:
            f = run_tool(con, tool, scope)
            out = factcheck.check(" ".join(f.plain), "\n".join(f.lines))
            assert out.passed, (tool, scope, out.unsupported, f.plain)
    for q in SCENARIO_QUESTIONS.values():
        route = rule_route(q, week)
        f = run_tool(con, route.tool, route.scope, route.reason, route.asset)
        assert factcheck.check(" ".join(f.plain), "\n".join(f.lines)).passed


# ------------------------------------------------------------------ the fact check itself

FACTS = "OEE for the plant: 86.9%. Downtime: 431 min across 35 cell stops. C01-R01 stopped at 10:08 on Tue 1 Sep."


@pytest.mark.parametrize("reply", [
    "**OEE was 86.9%.** The plant lost 431 minutes to 35 stops.",
    "OEE was about 87%. C01-R01 stopped at 10:08 on Tue 1 Sep.",
    "Robot C01-R01 in cell C01 had the longest stop.",
])
def test_fact_check_accepts_supported_numbers(reply):
    assert factcheck.check(reply, FACTS).passed


@pytest.mark.parametrize("reply, bad", [
    ("OEE was 88.2%.", "88.2"),
    ("The plant lost 450 minutes.", "450"),
    ("C01-R01 stopped at 10:15.", "10:15"),
    ("There were 4 stops.", "4"),
])
def test_fact_check_rejects_invented_numbers(reply, bad):
    out = factcheck.check(reply, FACTS)
    assert not out.passed and bad in out.unsupported


def test_cut_off_ai_reply_is_never_shown(con, monkeypatch):
    """A reply that ran out of room is rejected even when its numbers are right."""
    from signal_api.ask import engine
    from signal_api.bedrock import Reply

    def fake_model(prompt, **kw):
        return Reply(text="**C04 lost 28 minutes on", model_id="fake", latency_ms=1,
                     input_tokens=1, output_tokens=1, stop_reason="max_tokens")

    monkeypatch.setattr(engine, "ask_model", fake_model)
    r = engine.ask(con, "Why did C04 stop on Wednesday morning?")
    assert r["mode"] == "fallback"
    assert r["fact_check"]["cut_off"]
    assert "pieces short" in " ".join(r["text"])  # the complete calculated answer is shown instead
