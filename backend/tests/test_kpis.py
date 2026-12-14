"""The SQL KPI engine must give exactly the numbers the frontend shows today."""
import pytest

from signal_api import snapshot as snap
from signal_api.kpis import Scope, kpi_block


def _diff(a, b, path="", out=None):
    out = [] if out is None else out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append(f"{path}.{k} missing on one side")
            else:
                _diff(a[k], b[k], f"{path}.{k}", out)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append(f"{path}: {len(a)} items vs {len(b)}")
        else:
            for i, (x, y) in enumerate(zip(a, b)):
                _diff(x, y, f"{path}[{i}]", out)
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        if abs(a - b) > 1e-9:
            out.append(f"{path}: {a} vs {b}")
    elif a != b:
        out.append(f"{path}: {a!r} vs {b!r}")
    return out


@pytest.fixture(scope="module")
def built(db, settings):
    con, info = db
    return snap.full_snapshot(con.cursor(), settings, info)


@pytest.mark.parametrize("section", ["plant", "daily", "cells", "pareto", "events", "tables", "scenarios", "evidence"])
def test_section_matches_reference(built, reference_snapshot, section):
    assert _diff(built[section], reference_snapshot[section]) == []


def test_headline_plant_numbers(con):
    k = kpi_block(con)
    assert k["oee"] == pytest.approx(0.869, abs=5e-5)
    assert k["downtime_min"] == 431
    assert k["stops"] == 35
    assert k["mttr_min"] == pytest.approx(11.6667, abs=5e-5)
    assert k["oee"] == pytest.approx(k["availability"] * k["performance"] * k["quality"], abs=1e-3)


def test_slices(con):
    c01 = kpi_block(con, Scope(cell="C01"))
    tuesday_s1 = kpi_block(con, Scope(cell="C01", date="2026-09-01", shift=1))
    assert c01["planned_qty"] > tuesday_s1["planned_qty"] > 0
    assert kpi_block(con, Scope(date="2026-09-06")) == {}  # Sunday: no production planned
