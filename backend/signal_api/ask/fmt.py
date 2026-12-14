"""Formatting helpers: numbers and dates written the same way everywhere (UI, facts, fallback answers)."""
from __future__ import annotations

from datetime import date, datetime

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

REASONS = {
    "CLAMP_FAULT": "clamp fault",
    "SENSOR_FAULT": "sensor fault",
    "WIRE_FEED": "wire feed fault",
    "COOLING_FAULT": "cooling fault",
    "MATERIAL_STARVED": "material shortage",
    "QUALITY_HOLD": "quality hold",
    "LASER_OPTICS": "laser optics fault",
}


def pct(v: float | None, digits: int = 1) -> str:
    return "–" if v is None else f"{v * 100:.{digits}f}%"


def num(v: float | int | None, digits: int = 0) -> str:
    return "–" if v is None else f"{v:,.{digits}f}"


def _as_date(v) -> date:
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    return date.fromisoformat(str(v)[:10])


def date_label(v) -> str:
    """'2026-09-01' -> 'Tue 1 Sep'"""
    d = _as_date(v)
    return f"{DAYS[d.weekday()]} {d.day} {MONTHS[d.month - 1]}"


def hhmm(v) -> str:
    """'2026-09-01 10:08' or a datetime -> '10:08'"""
    if isinstance(v, datetime):
        return v.strftime("%H:%M")
    return str(v)[11:16]


def reason_label(code: str | None) -> str:
    if not code:
        return "unknown reason"
    return REASONS.get(code, code.replace("_", " ").lower())
