"""The four documented trace scenarios, phrased the way a plant manager would ask.

Expected answers are read from the reference evidence (web/src/data/snapshot.json, built
independently by data/build_snapshot.py), not typed in by hand.
"""

SCENARIO_QUESTIONS = {
    "SC01": "What caused the C01 downtime on Tuesday shift 1, and how long did we lose?",
    "SC02": "Why did C04 stop on Wednesday morning?",
    "SC03": "What happened at C07's gauge check on Thursday shift 2?",
    "SC04": "What stopped C05's laser robot on Friday?",
}


def expected(reference_snapshot: dict, sc: str) -> dict:
    """Key facts each answer must contain: stop record, minutes lost, and the scenario's tell-tale detail."""
    ev = reference_snapshot["evidence"][sc]
    stop = ev["stop"][0]
    exp = {"stop_id": stop["record_id"], "minutes": str(stop["duration_min"]), "must_mention": []}
    if sc in ("SC01", "SC04"):
        exp["must_mention"].append(ev["repair"][0]["restored_at"][11:16])  # restore time
        exp["cause_words"] = ev["repair"][0]["confirmed_cause"].lower().split()[-2:]  # e.g. "coolant hose"
    if sc == "SC02":
        exp["must_mention"].append(str(ev["shortage"][0]["short_qty"]))
        exp["cause_words"] = ["short"]
    if sc == "SC03":
        fail = next(g for g in ev["gauge"] if g["result"] == "FAIL")
        exp["must_mention"].append(str(fail["actual_mm"]))
        exp["cause_words"] = ["gauge"]
    return exp
