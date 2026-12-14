"""Decide which fact query a question needs, and for which cell, day and shift.

Two steps:
  1. Rules: clear wording ("OEE", "scrap", "why did C04 stop on Wednesday") is matched directly.
     Fast, free and predictable.
  2. AI: if the rules find nothing, the model picks a query from a fixed list and fills in the
     cell/day/shift. Its choice is checked against the database before use. The AI never writes SQL.
"""
from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from datetime import date, timedelta

import duckdb

from ..bedrock import BedrockError, ask_model
from ..kpis import Scope
from .tools import TOOLS


@dataclass
class Route:
    tool: str
    cell: str | None = None
    date: str | None = None
    shift: int | None = None
    reason: str | None = None
    asset: str | None = None
    router: str = "rules"

    @property
    def scope(self) -> Scope:
        return Scope(cell=self.cell, date=self.date, shift=self.shift)

    def as_dict(self) -> dict:
        return asdict(self)


WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

REASON_WORDS = [
    (r"coolant|cooling|overheat", "COOLING_FAULT"),
    (r"laser|optic|protective window", "LASER_OPTICS"),
    (r"gauge|quality hold|datum|locator|on hold", "QUALITY_HOLD"),
    (r"shortage|starv|ran out of|material", "MATERIAL_STARVED"),
    (r"clamp", "CLAMP_FAULT"),
    (r"sensor", "SENSOR_FAULT"),
    (r"wire feed|wire", "WIRE_FEED"),
]

ASSET_RE = re.compile(r"\b(c(?:0[1-9]|10))[-\s]?(r\d{1,2}|fixture|conveyor)\b", re.I)
CELL_RE = re.compile(r"\bc(?:ell)?\s?-?(0?[1-9]|10)\b", re.I)


class Week:
    """The dates the plant data covers, so 'Tuesday' can be turned into a real date."""

    def __init__(self, con: duckdb.DuckDBPyConnection):
        start, end = con.execute('SELECT CAST(min(date) AS DATE), CAST(max(date) AS DATE) FROM "Materials_Inventory"').fetchone()
        self.start, self.end = start, end
        self.days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
        self.cells = [r[0] for r in con.execute('SELECT cell_id FROM "Ref_Cells" ORDER BY cell_id').fetchall()]
        self.assets = {r[0] for r in con.execute('SELECT asset_id FROM "Ref_Assets"').fetchall()}

    def weekday(self, name: str) -> date | None:
        i = WEEKDAYS.index(name)
        return next((d for d in self.days if d.weekday() == i), None)


def _find_date(q: str, week: Week) -> str | None:
    m = re.search(r"\b(20\d\d)-(\d\d)-(\d\d)\b", q)
    if m:
        return m.group(0)
    for name in WEEKDAYS:
        if re.search(rf"\b{name[:3]}(?:{name[3:]})?\b", q):
            d = week.weekday(name)
            return d.isoformat() if d else None
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(" + "|".join(MONTHS) + r")[a-z]*\b", q) or \
        re.search(r"\b(" + "|".join(MONTHS) + r")[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b", q)
    if m:
        a, b = m.groups()
        day, mon = (a, b) if a.isdigit() else (b, a)
        month = MONTHS.index(mon[:3]) + 1
        d = next((x for x in week.days if x.month == month and x.day == int(day)), None)
        return d.isoformat() if d else f"{week.start.year}-{month:02d}-{int(day):02d}"
    return None


def _find_shift(q: str) -> int | None:
    if re.search(r"\bshift\s?(1|one)\b|\bfirst shift\b|\bmorning\b|\bday shift\b|\bearly shift\b", q):
        return 1
    if re.search(r"\bshift\s?(2|two)\b|\bsecond shift\b|\bafternoon\b|\bevening\b|\blate shift\b|\bnight\b", q):
        return 2
    return None


def extract(question: str, week: Week) -> dict:
    q = question.lower()
    asset = None
    m = ASSET_RE.search(q)
    if m:
        cand = f"{m.group(1).upper()}-{m.group(2).upper()}"
        asset = cand if cand in week.assets else None
    cell = None
    m = CELL_RE.search(q)
    if m:
        cell = f"C{int(m.group(1)):02d}"
    if asset and not cell:
        cell = asset[:3]
    reason = next((code for pat, code in REASON_WORDS if re.search(pat, q)), None)
    return {"cell": cell, "date": _find_date(q, week), "shift": _find_shift(q), "reason": reason, "asset": asset}


def rule_route(question: str, week: Week) -> Route | None:
    q = question.lower()
    e = extract(question, week)

    def route(tool: str, **drop) -> Route:
        r = Route(tool, **e)
        for k in drop:
            setattr(r, k, None)
        return r

    if re.search(r"early warning|warning|predict|anomal|flagged|z.?score|see it coming|saw it coming|advance notice|early sign", q):
        return route("early_warning", reason=None)
    if re.search(r"\btop (\d+ )?(cause|reason)|biggest (loss|cause)|pareto|causes of (the )?(downtime|stops)|downtime by|main cause", q):
        return route("downtime_causes", reason=None, asset=None)
    if re.search(r"\boee\b|effectiveness|\bavailability\b|\bperformance\b|\bkpis?\b", q):
        return route("kpi_summary", reason=None, asset=None)
    if re.search(r"\bmttr\b|\bmtbf\b|mean time|repair time|time to (repair|restore)", q):
        return route("maintenance", reason=None, asset=None)
    if re.search(r"\bscrap|reject|first.?pass|\bfpy\b|\byield\b|rework|\bquality\b(?! hold)", q):
        return route("quality", reason=None, asset=None)
    if re.search(r"\boutput\b|produced|\bproduction\b|plan attainment|attainment|how many (units|parts|bodies|cars)|\bunits\b", q):
        return route("output_vs_plan", reason=None, asset=None)
    stopish = re.search(r"\bstop|stopp|\bdown\b|downtime|\blost\b|\bloss|lose|happen|\bcause|\bwhy\b|fault|breakdown|"
                        r"\bhold\b|shortage|starv|gauge|went wrong|problem|issue|repair", q)
    if stopish and (e["cell"] or e["asset"] or e["date"] or e["reason"]):
        return route("stop_event")
    if re.search(r"downtime|stoppages|\bstops\b|lost time", q):
        return route("downtime_causes", reason=None, asset=None)
    return None


ROUTER_SYSTEM = """You route questions about a car-body welding plant to one data query.
Reply with ONLY a JSON object, no other text:
{"tool": "<one of the tool names>", "cell": "C01".."C10" or null, "date": "YYYY-MM-DD" or null,
 "shift": 1 or 2 or null, "reason": "<stop reason code>" or null, "asset": "<asset id like C01-R01>" or null}
Use "unsupported" when none of the tools can answer the question. Never invent a cell, date or asset."""


def ai_route(question: str, week: Week, model_id: str | None = None) -> tuple[Route | None, dict]:
    tools = "\n".join(f"- {k}: {v}" for k, v in TOOLS.items())
    days = ", ".join(f"{WEEKDAYS[d.weekday()].capitalize()} = {d.isoformat()}" for d in week.days)
    prompt = (f"Tools:\n{tools}\n\nStop reason codes: COOLING_FAULT, LASER_OPTICS, QUALITY_HOLD, MATERIAL_STARVED, "
              f"CLAMP_FAULT, SENSOR_FAULT, WIRE_FEED\nCells: {', '.join(week.cells)}\nThe data covers one week: {days}. "
              f"Shift 1 is 06:00-14:00, shift 2 is 14:00-22:00.\n\nQuestion: {question}")
    usage = {"input_tokens": 0, "output_tokens": 0, "latency_ms": 0}
    try:
        reply = ask_model(prompt, system=ROUTER_SYSTEM, model_id=model_id, max_tokens=150)
    except BedrockError:
        return None, usage
    usage = {"input_tokens": reply.input_tokens, "output_tokens": reply.output_tokens, "latency_ms": reply.latency_ms}
    m = re.search(r"\{.*\}", re.sub(r"<think>.*?</think>", "", reply.text, flags=re.S), re.S)
    if not m:
        return None, usage
    try:
        d = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None, usage
    tool = d.get("tool")
    if tool not in TOOLS:
        return None, usage
    # Check every value against the database before using it.
    cell = d.get("cell") if d.get("cell") in week.cells else None
    try:
        dt = date.fromisoformat(str(d.get("date"))) if d.get("date") else None
    except ValueError:
        dt = None
    day = dt.isoformat() if dt and week.start <= dt <= week.end else None
    shift = d.get("shift") if d.get("shift") in (1, 2) else None
    codes = {c for _, c in REASON_WORDS}
    reason = d.get("reason") if d.get("reason") in codes else None
    asset = d.get("asset") if d.get("asset") in week.assets else None
    return Route(tool, cell, day, shift, reason, asset, router="ai"), usage
