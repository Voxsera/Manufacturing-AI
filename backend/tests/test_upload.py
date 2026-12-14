"""Admin uploads: a file goes live only if every check passes, and every upload is logged.

No AWS calls: S3 is replaced by an in-memory stand-in, and all files live in a temporary folder.
"""
import shutil

import pytest
from fastapi.testclient import TestClient

from signal_api import auth, main, storage
from signal_api.checks import CheckResult
from signal_api.config import get_settings
from signal_api.loader import LoadRejected
from signal_api.main import app


class FakeS3:
    def __init__(self, workbook):
        self.workbook = workbook
        self.live: list[dict] = []
        self.rejected: list[dict] = []

    def sync_live(self):
        if not storage.CACHE_FILE.exists():
            storage.CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(self.workbook, storage.CACHE_FILE)
        return {"version": f"v{len(self.live) or 1}"}

    def put_live(self, data, name, who, checks):
        self.live.append({"name": name, "who": who, "checks": checks, "size": len(data)})
        return f"v{len(self.live) + 1}"

    def put_rejected(self, data, name, who, checks):
        self.rejected.append({"name": name, "who": who, "checks": checks})
        return f"rejected/{name}"

    def history(self):
        return [{"status": "accepted", **x} for x in self.live] + [{"status": "rejected", **x} for x in self.rejected]


@pytest.fixture(scope="module")
def setup(tmp_path_factory, settings):
    tmp = tmp_path_factory.mktemp("upload")
    s = get_settings().model_copy(
        update={"signal_s3_bucket": "test-bucket", "signal_db": tmp / "upload.duckdb", "cognito_user_pool_id": ""}
    )
    fake = FakeS3(settings.signal_workbook)
    mp = pytest.MonkeyPatch()
    for mod in (main, storage, auth):
        mp.setattr(mod, "get_settings", lambda: s)
    mp.setattr(storage, "CACHE_FILE", tmp / "live" / "plant-data.xlsx")
    mp.setattr(storage, "CACHE_VERSION", tmp / "live" / "version.json")
    mp.setattr(storage, "INCOMING_FILE", tmp / "incoming" / "plant-data.xlsx")
    for name in ("sync_live", "put_live", "put_rejected", "history"):
        mp.setattr(storage, name, getattr(fake, name))
    with TestClient(app) as c:
        yield c, fake, settings.signal_workbook, mp
    mp.undo()


def send(client, name, data):
    return client.post("/api/admin/upload", files={"file": (name, data, "application/octet-stream")})


def test_backend_reads_the_live_file_from_s3(setup):
    client, *_ = setup
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["data_source"] == "s3" and h["checks_passed"] == 19


def test_only_workbooks_are_accepted(setup):
    client, fake, *_ = setup
    assert send(client, "notes.csv", b"a,b\n1,2").status_code == 400
    assert send(client, "fake.xlsx", b"hello, not a workbook").status_code == 400
    assert fake.live == []


def test_unreadable_workbook_is_rejected_and_old_data_stays(setup):
    client, fake, *_ = setup
    r = send(client, "broken.xlsx", b"PK\x03\x04 this is not really a workbook")
    assert "could not open" in r.json()["message"]
    assert r.status_code == 422 and r.json()["status"] == "rejected"
    assert fake.live == [] and fake.rejected[-1]["name"] == "broken.xlsx"
    assert client.get("/api/health").json()["checks_passed"] == 19  # still live


def test_workbook_missing_sheets_is_rejected_with_their_names(setup, tmp_path):
    from openpyxl import Workbook

    client, fake, *_ = setup
    wb = Workbook()
    wb.active.title = "Prod_Hourly_Output"
    path = tmp_path / "short.xlsx"
    wb.save(path)
    r = send(client, "short.xlsx", path.read_bytes())
    body = r.json()
    assert r.status_code == 422 and body["failed"][0]["check"] == "Required sheets present"
    assert body["failed"][0]["failures"] == 187 and "Prod_Hourly_Output" not in body["failed"][0]["detail"]
    assert fake.live == []


def test_failed_checks_reject_the_file_and_report_why(setup, monkeypatch):
    client, fake, workbook, _ = setup

    def failing_build(*a, **k):
        raise LoadRejected([CheckResult("Chronology", "FAIL", 3, "3 shipments delivered before they left")])

    monkeypatch.setattr(main, "build_database", failing_build)
    r = send(client, "bad-week.xlsx", workbook.read_bytes())
    monkeypatch.undo()
    body = r.json()
    assert r.status_code == 422 and body["failed"][0]["check"] == "Chronology"
    assert "still live" in body["message"]
    assert fake.live == [] and "Chronology" in fake.rejected[-1]["checks"]
    assert client.get("/api/health").json()["checks_passed"] == 19


def test_good_workbook_goes_live_and_is_logged(setup):
    client, fake, workbook, _ = setup
    r = send(client, "week-2.xlsx", workbook.read_bytes())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "accepted" and body["checks_passed"] == body["checks_total"] == 19
    assert fake.live[-1]["name"] == "week-2.xlsx" and fake.live[-1]["checks"] == "all checks passed"
    log = client.get("/api/admin/uploads").json()
    assert log["enabled"] and [x["status"] for x in log["history"]].count("accepted") == 1
    assert client.get("/api/snapshot").status_code == 200

