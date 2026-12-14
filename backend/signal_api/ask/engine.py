"""Ask Signal: question in, checked answer out.

  1. Route   - rules (or, if they find nothing, the AI) choose a fact query and its cell/day/shift.
  2. Facts   - SQL runs the query and collects the source records. This is where every number comes from.
  3. Explain - the AI writes a short plain-language answer using only those facts.
  4. Check   - every number in the reply must appear in the facts. If not, the AI gets one more try
               with the problem pointed out; if it fails again, Signal shows the template answer.
  5. Sources - table names and record IDs always come from step 2, never from the AI.
"""
from __future__ import annotations

import re
import time

import duckdb

from ..bedrock import BedrockError, ask_model
from ..config import get_settings
from . import factcheck
from .router import Route, Week, ai_route, rule_route
from .tools import Facts, run_tool

SYSTEM = """You are Signal, an assistant for plant managers and operators at a car-body welding plant.
You explain facts that were already calculated from the plant's own records.

Rules:
1. Use ONLY the facts provided. Never calculate, estimate, convert or invent numbers.
2. Every number, time and date you write must appear in the facts exactly as written there.
3. If the facts do not answer the question, say so plainly instead of guessing.
4. Answer in 1 to 3 short paragraphs of plain English. Start with the direct answer in bold (**like this**).
5. No headings, no bullet lists, no preamble, and do not mention table names or record IDs."""

def _paragraphs(text: str) -> list[str]:
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    parts = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    return parts or [text]


def _prompt(question: str, facts: Facts, problem: list[str] | None = None) -> str:
    lines = "\n".join(f"- {line}" for line in facts.lines)
    p = f"Question: {question}\n\nFacts from the plant records ({facts.scope}):\n{lines}"
    if problem:
        p += (f"\n\nYour previous answer used numbers that are not in the facts: {', '.join(problem)}. "
              "Write the answer again using only numbers that appear in the facts.")
    return p


def ask(con: duckdb.DuckDBPyConnection, question: str, model_id: str | None = None, use_ai: bool = True) -> dict:
    started = time.perf_counter()
    model_id = model_id or get_settings().signal_model_id
    week = Week(con)
    usage = {"input_tokens": 0, "output_tokens": 0, "ai_calls": 0}
    notes: list[str] = []

    route = rule_route(question, week)
    if route is None and use_ai:
        route, u = ai_route(question, week, model_id)
        usage["input_tokens"] += u["input_tokens"]
        usage["output_tokens"] += u["output_tokens"]
        usage["ai_calls"] += 1
    if route is None:
        route = Route("unsupported", router="rules" if not use_ai else "ai")

    facts = run_tool(con, route.tool, route.scope, route.reason, route.asset, question)
    result = {
        "question": question,
        "text": facts.plain,
        "facts": facts.key_facts,
        "sources": facts.sources,
        "mode": "fallback",
        "route": route.as_dict(),
        "model_id": None,
        "fact_check": None,
        "notes": notes,
    }

    if not facts.answerable:
        result["mode"] = "no_data"
    elif use_ai:
        facts_text = "\n".join(facts.lines)
        problem = None
        for attempt in (1, 2):
            try:
                reply = ask_model(_prompt(question, facts, problem), system=SYSTEM, model_id=model_id)
            except BedrockError as e:
                notes.append(f"AI unavailable, showing the calculated answer: {e}")
                break
            usage["input_tokens"] += reply.input_tokens
            usage["output_tokens"] += reply.output_tokens
            usage["ai_calls"] += 1
            paragraphs = _paragraphs(reply.text)
            outcome = factcheck.check("\n".join(paragraphs), facts_text, question)
            cut_off = reply.stop_reason == "max_tokens"
            result["fact_check"] = {"passed": outcome.passed and not cut_off, "attempts": attempt,
                                    "numbers_checked": outcome.numbers_checked, "unsupported": outcome.unsupported,
                                    "cut_off": cut_off}
            if cut_off:
                # A reply that ran out of room is incomplete: never show it, even if its numbers are right.
                notes.append("The AI's reply was cut off before it finished.")
                problem = None
                continue
            if outcome.passed and paragraphs:
                result.update(text=paragraphs, mode="ai", model_id=model_id)
                break
            problem = outcome.unsupported
        if result["mode"] != "ai" and result["fact_check"] and result["fact_check"]["unsupported"]:
            notes.append("The AI's wording did not pass the number check, so the calculated answer is shown instead.")

    result["usage"] = usage
    result["latency_ms"] = int((time.perf_counter() - started) * 1000)
    return result
