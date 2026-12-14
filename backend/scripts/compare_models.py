"""Compare the candidate AI models on the same Ask Signal questions.

Run from the backend folder:
    uv run python scripts/compare_models.py
    uv run python scripts/compare_models.py --models qwen.qwen3-32b-v1:0 google.gemma-3-27b-it

For each model and question it records: whether the answer was right (key numbers and the
source record present), whether the AI's wording passed the number check first time, speed,
tokens and cost. Results go to backend/reports/model_comparison.md (and .json).

Cost: roughly 1,000 tokens per question, about 10 questions per model: a few US cents in total.
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from signal_api.ask import ask  # noqa: E402
from signal_api.config import BACKEND_DIR, get_settings  # noqa: E402
from signal_api.loader import open_database  # noqa: E402

MODELS = [
    "qwen.qwen3-32b-v1:0",
    "qwen.qwen3-coder-30b-a3b-v1:0",
    "qwen.qwen3-next-80b-a3b",
    "google.gemma-3-12b-it",
    "google.gemma-3-27b-it",
    "us.amazon.ergo-1.0",
]

# USD per 1 million tokens (input, output), on-demand, us-east-1.
# Qwen prices were read from the Bedrock console; Gemma prices are from the AWS pricing page and
# should be confirmed in the console. None = not known yet (cost shown as "?").
PRICES = {
    "qwen.qwen3-32b-v1:0": (0.15, 0.60),
    "qwen.qwen3-coder-30b-a3b-v1:0": (0.15, 0.60),
    "qwen.qwen3-next-80b-a3b": None,
    "google.gemma-3-12b-it": (0.09, 0.29),
    "google.gemma-3-27b-it": (0.23, 0.38),
    "us.amazon.ergo-1.0": None,
}

# question, what a right answer must contain, the record that must be a source, the acceptable modes, the right tool
QUESTIONS = [
    ("What caused the C01 downtime on Tuesday shift 1, and how long did we lose?", ["42", "coolant"], "Prod_Stoppages-00006", None, "stop_event"),
    ("Why did C04 stop on Wednesday morning?", ["28", "40"], "Prod_Stoppages-00010", None, "stop_event"),
    ("What happened at C07's gauge check on Thursday shift 2?", ["18", "100.82"], "Prod_Stoppages-00022", None, "stop_event"),
    ("What stopped C05's laser robot on Friday?", ["25", "window"], "Prod_Stoppages-00025", None, "stop_event"),
    ("What were the top causes of downtime this week?", ["431", "clamp"], None, None, "downtime_causes"),
    ("What was OEE for shift 2?", ["87.1%"], None, None, "kpi_summary"),
    ("What was the scrap rate for C05?", ["1.32%"], None, None, "quality"),
    ("What is our MTTR?", ["11.7"], None, None, "maintenance"),
    # no rule matches these two, so the AI has to pick the query itself
    ("How did the plant do on the 2nd of September?", [], None, None, "kpi_summary"),
    ("Was anything wrong with the conveyor in C04 midweek?", [], None, None, "stop_event"),
    # guard rail: the data cannot answer this
    ("What was the electricity cost this week?", [], None, {"no_data"}, "unsupported"),
]

THROTTLED = "Too many tokens"


def run_question(con, q, model, retries=4):
    for attempt in range(retries):
        r = ask(con, q, model_id=model)
        throttled = any(THROTTLED in n for n in r["notes"])
        if not throttled:
            return r, attempt
        time.sleep(30 * (attempt + 1))
    return r, retries


def score(r, must, record, modes, tool):
    text = " ".join(r["text"]).lower()
    ids = {rid for s in r["sources"] for rid in s["records"]}
    ok = all(m.lower() in text for m in must) and (record is None or record in ids)
    ok = ok and r["route"]["tool"] == tool
    if modes:
        ok = ok and r["mode"] in modes
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="*", default=MODELS)
    ap.add_argument("--pause", type=float, default=3.0, help="seconds between questions (gentle on AWS limits)")
    args = ap.parse_args()

    s = get_settings()
    con, _ = open_database(s.signal_workbook, s.signal_db)
    rows, summary = [], []
    for model in args.models:
        print(f"\n=== {model}")
        mres = []
        for q, must, record, modes, tool in QUESTIONS:
            r, waits = run_question(con.cursor(), q, model)
            fc = r["fact_check"] or {}
            ok = score(r, must, record, modes, tool)
            price = PRICES.get(model)
            u = r["usage"]
            cost = None if price is None else (u["input_tokens"] * price[0] + u["output_tokens"] * price[1]) / 1e6
            row = {
                "model": model, "question": q, "correct": ok, "mode": r["mode"], "tool": r["route"]["tool"],
                "router": r["route"]["router"], "fact_check_first_try": bool(fc.get("passed")) and fc.get("attempts") == 1,
                "fact_check_attempts": fc.get("attempts"), "unsupported": fc.get("unsupported"),
                "latency_ms": r["latency_ms"], "input_tokens": u["input_tokens"], "output_tokens": u["output_tokens"],
                "cost_usd": cost, "throttle_waits": waits, "answer": r["text"], "notes": r["notes"],
            }
            mres.append(row)
            print(f"  {'OK ' if ok else 'BAD'} {r['mode']:9} {r['latency_ms']:>6}ms  {q[:60]}")
            time.sleep(args.pause)
        rows += mres
        ai_rows = [x for x in mres if x["mode"] != "no_data"]
        costs = [x["cost_usd"] for x in mres if x["cost_usd"] is not None]
        summary.append({
            "model": model,
            "correct": sum(x["correct"] for x in mres),
            "questions": len(mres),
            "ai_answers": sum(x["mode"] == "ai" for x in mres),
            "ai_possible": len(ai_rows),
            "first_try_pass": sum(x["fact_check_first_try"] for x in ai_rows),
            "median_latency_ms": int(statistics.median(x["latency_ms"] for x in mres)),
            "avg_tokens": int(statistics.mean(x["input_tokens"] + x["output_tokens"] for x in mres)),
            "cost_per_answer_usd": (sum(costs) / len(costs)) if len(costs) == len(mres) else None,
            "throttled": sum(x["throttle_waits"] > 0 for x in mres),
        })

    out_dir = BACKEND_DIR / "reports"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "model_comparison.json").write_text(json.dumps({"summary": summary, "rows": rows}, indent=1), encoding="utf-8")

    lines = [
        "# Ask Signal: model comparison",
        f"Run on {datetime.now():%Y-%m-%d %H:%M}. {len(QUESTIONS)} questions per model, same facts for every model.",
        "",
        "| Model | Right answers | AI wording used | Passed number check first try | Median time | Tokens per answer | Cost per answer |",
        "|---|---|---|---|---|---|---|",
    ]
    for m in summary:
        cost = "?" if m["cost_per_answer_usd"] is None else f"${m['cost_per_answer_usd']:.5f}"
        lines.append(f"| `{m['model']}` | {m['correct']}/{m['questions']} | {m['ai_answers']}/{m['ai_possible']} | "
                     f"{m['first_try_pass']}/{m['ai_possible']} | {m['median_latency_ms'] / 1000:.1f} s | {m['avg_tokens']} | {cost} |")
    lines += [
        "",
        "**Right answers**: the key numbers and the source record are in the answer, and the right query was used. "
        "**AI wording used**: the AI's text passed the number check (otherwise the calculated template answer is shown, "
        "which is still right). **Cost** uses the prices in `scripts/compare_models.py`.",
        "",
        "## Answers",
    ]
    for model in args.models:
        lines.append(f"\n### `{model}`")
        for x in (r for r in rows if r["model"] == model):
            flag = "✅" if x["correct"] else "❌"
            lines.append(f"\n**{flag} {x['question']}**  \n_{x['mode']}, {x['tool']} via {x['router']}, "
                         f"{x['latency_ms']} ms, number check attempts: {x['fact_check_attempts']}"
                         + (f", rejected numbers: {x['unsupported']}" if x["unsupported"] else "") + "_\n")
            lines += [f"> {p}" for p in x["answer"]]
            if x["notes"]:
                lines.append(f"\n_Note: {' '.join(x['notes'])}_")
    (out_dir / "model_comparison.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"\nReport written to {out_dir / 'model_comparison.md'}")


if __name__ == "__main__":
    main()
