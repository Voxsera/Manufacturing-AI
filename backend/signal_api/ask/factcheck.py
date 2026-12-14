"""Fact check: every number in the AI's reply must come from the query results.

How it works:
  * Identifiers (C01, C01-R01, WO numbers, fault codes) are set aside: they are names, not quantities.
  * Clock times (10:08) must appear in the facts exactly.
  * Every other number must equal a number in the facts or the question, or be that number
    rounded (86.9 may be written as 87). Rounding is only accepted for numbers of 10 or more
    or with decimals, so a small count like "3" must match exactly.
Anything else is reported as unsupported, and the reply is rejected.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

ID_RE = re.compile(r"\b[A-Za-z][A-Za-z_]*[-_]?\d+(?:[-_][A-Za-z0-9]+)*\b")
TIME_RE = re.compile(r"\b\d{1,2}:\d{2}\b")
DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
NUM_RE = re.compile(r"(?<![\w.])-?\d[\d,]*(?:\.\d+)?")


@dataclass
class CheckOutcome:
    passed: bool
    numbers_checked: int
    unsupported: list[str] = field(default_factory=list)


def _clean(text: str) -> str:
    return text.replace("**", "").replace("−", "-").replace("–", "-")


def extract(text: str) -> tuple[list[str], list[str], list[str]]:
    """Return (numbers, times, dates) found in text, ignoring identifiers."""
    t = _clean(text)
    dates = DATE_RE.findall(t)
    t = DATE_RE.sub(" ", t)
    times = TIME_RE.findall(t)
    t = TIME_RE.sub(" ", t)
    t = ID_RE.sub(" ", t)
    nums = [n.rstrip(",") for n in NUM_RE.findall(t)]
    return nums, times, dates


def _value(n: str) -> float:
    return float(n.replace(",", ""))


def _decimals(n: str) -> int:
    return len(n.split(".")[1]) if "." in n else 0


def check(reply: str, facts_text: str, question: str = "") -> CheckOutcome:
    allowed_nums, allowed_times, allowed_dates = extract(facts_text + "\n" + question)
    allowed = {_value(n) for n in allowed_nums}
    times = {t.zfill(5) for t in allowed_times}
    nums, rtimes, rdates = extract(reply)
    bad: list[str] = []
    for t in rtimes:
        if t.zfill(5) not in times:
            bad.append(t)
    for d in rdates:
        if d not in allowed_dates:
            bad.append(d)
    for n in nums:
        v, d = _value(n), _decimals(n)
        if v in allowed:
            continue
        if any(round(a, d) == v and (d > 0 or abs(a) >= 10) for a in allowed):
            continue
        bad.append(n)
    return CheckOutcome(passed=not bad, numbers_checked=len(nums) + len(rtimes) + len(rdates), unsupported=bad)
