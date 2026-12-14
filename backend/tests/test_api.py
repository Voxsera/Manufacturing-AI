"""The HTTP endpoints the frontend will call."""
import pytest
from fastapi.testclient import TestClient

from signal_api.auth import require_user
from signal_api.main import app


@pytest.fixture(scope="module")
def client(db):
    # These tests are about the data, not sign-in (see test_auth.py), so sign-in is skipped here
    # even if backend/.env has Cognito switched on.
    app.dependency_overrides[require_user] = lambda: None
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.pop(require_user, None)


def test_health(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok"
    assert h["tables"] == 188 and h["checks_passed"] == 19


def test_snapshot_has_every_section(client):
    s = client.get("/api/snapshot").json()
    for key in ["meta", "plant", "daily", "cells", "pareto", "events", "tables", "checks", "scenarios", "evidence", "early_warning"]:
        assert key in s
    assert s["meta"]["records"] == 36097 and s["meta"]["cells"] == 10


def test_cell_lookup(client):
    assert client.get("/api/cells/c01").json()["robots"] == 48
    assert client.get("/api/cells/C99").status_code == 404


def test_kpis_for_a_slice(client):
    k = client.get("/api/kpis", params={"cell": "C01", "date": "2026-09-01", "shift": 1}).json()
    assert 0 < k["oee"] <= 1
    assert client.get("/api/kpis", params={"date": "2026-09-06"}).status_code == 404


def test_evidence_and_events(client):
    ev = client.get("/api/evidence/sc01").json()
    assert ev["stop"][0]["record_id"] == "Prod_Stoppages-00006"
    assert all(e["cell"] == "C04" for e in client.get("/api/events", params={"cell": "C04"}).json())


def test_kpi_definitions(client):
    keys = [d["key"] for d in client.get("/api/kpi-definitions").json()]
    assert keys == ["oee", "availability", "performance", "quality", "plan_attainment", "scrap_rate", "downtime", "mttr"]
