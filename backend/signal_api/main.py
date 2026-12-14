"""Signal API.

Run locally (from the backend folder):
    uv run uvicorn signal_api.main:app --reload --port 8000
Then open http://localhost:8000/docs to see and try every endpoint.
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock

from fastapi import Depends, FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import snapshot as snap
from . import storage
from .ask import ask
from .auth import require_admin, require_user
from .config import get_settings
from .early_warning import early_warning
from .kpis import KPI_DEFS, Scope, kpi_block
from .loader import LoadInfo, LoadRejected, build_database, open_database

log = logging.getLogger("signal")


class State:
    """The open database and a cached copy of the data sets (the plant data only changes on reload)."""

    def __init__(self):
        self.lock = Lock()
        self.con = None
        self.info: LoadInfo | None = None
        self.data: dict | None = None
        # Where the live data came from: S3 version details, or the workbook on this computer.
        self.source: dict = {}
        # One upload at a time.
        self.upload_lock = Lock()

    def _close(self):
        with self.lock:
            if self.con is not None:
                self.con.close()
                self.con = None

    def _source_file(self) -> Path:
        """The live plant file: the newest accepted version in S3 if a bucket is set, else the laptop workbook."""
        s = get_settings()
        if not storage.enabled():
            self.source = {"kind": "local", "file": str(s.signal_workbook)}
            return s.signal_workbook
        try:
            details = storage.sync_live()
            self.source = {"kind": "s3", "bucket": s.signal_s3_bucket, "key": storage.LIVE_KEY, **details}
        except Exception as e:  # S3 unreachable: carry on with the last downloaded copy, if there is one
            if not storage.CACHE_FILE.exists():
                raise
            log.warning("S3 unreachable, using the last downloaded copy: %s", e)
            self.source = {
                "kind": "s3", "bucket": s.signal_s3_bucket, "key": storage.LIVE_KEY, **storage.cached_details(),
                "warning": "S3 could not be reached; showing the last downloaded copy.",
            }
        return storage.CACHE_FILE

    def load(self, force: bool = False):
        """Open (or rebuild) the database. If a rebuild is rejected, the current data stays live."""
        s = get_settings()
        con, info = open_database(self._source_file(), s.signal_db, force=force, before_swap=self._close)
        data = snap.full_snapshot(con.cursor(), s, info)
        self._close()
        with self.lock:
            self.con, self.info, self.data = con, info, data

    def cursor(self):
        if self.con is None:
            raise HTTPException(503, "Plant data is not loaded yet.")
        return self.con.cursor()


state = State()


@asynccontextmanager
async def lifespan(app: FastAPI):
    state.load()
    yield
    if state.con is not None:
        state.con.close()


# Every route checks the sign-in token (see auth.py), except /api/health and /api/auth/config.
app = FastAPI(title="Signal API", version="0.1.0", lifespan=lifespan, dependencies=[Depends(require_user)])
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _data() -> dict:
    if state.data is None:
        raise HTTPException(503, "Plant data is not loaded yet.")
    return state.data


@app.get("/api/health")
def health():
    s = get_settings()
    info = state.info
    return {
        "status": "ok" if info else "loading",
        "loaded_at": info.loaded_at if info else None,
        "tables": info.tables if info else 0,
        "records": info.records if info else 0,
        "checks_passed": sum(c["status"] == "PASS" for c in info.checks) if info else 0,
        "model_id": s.signal_model_id,
        "data_source": state.source.get("kind"),
        "data_version": state.source.get("version"),
    }


@app.get("/api/auth/config", summary="What the website needs to show the sign-in form (no secrets)")
def auth_config():
    s = get_settings()
    return {
        "enabled": s.auth_enabled,
        "region": s.cognito_region if s.auth_enabled else None,
        "user_pool_id": s.cognito_user_pool_id or None,
        "client_id": s.cognito_client_id or None,
    }


@app.get("/api/me", summary="Who is signed in, and their role")
def me(request: Request):
    user = getattr(request.state, "user", None)
    return user.as_dict() if user else {"email": None, "name": "Preview user", "role": None, "groups": []}


@app.get("/api/snapshot", summary="Everything the frontend shows, in one response (same shape as snapshot.json)")
def full():
    return _data()


@app.get("/api/meta")
def meta():
    return _data()["meta"]


@app.get("/api/plant", summary="Plant KPIs for the week: all shifts, shift 1, shift 2")
def plant():
    return _data()["plant"]


@app.get("/api/daily")
def daily():
    return _data()["daily"]


@app.get("/api/cells")
def cells():
    return _data()["cells"]


@app.get("/api/cells/{cell_id}")
def cell(cell_id: str):
    for c in _data()["cells"]:
        if c["id"].lower() == cell_id.lower():
            return c
    raise HTTPException(404, f"No cell called {cell_id}")


@app.get("/api/pareto", summary="Downtime by cause")
def pareto():
    return _data()["pareto"]


@app.get("/api/events")
def events(cell: str | None = None, limit: int = Query(500, ge=1, le=5000)):
    ev = _data()["events"]
    if cell:
        ev = [e for e in ev if e["cell"].lower() == cell.lower()]
    return ev[:limit]


@app.get("/api/tables", summary="The plant's data vault: every table, what one row means, and record counts")
def tables():
    return _data()["tables"]


@app.get("/api/checks", summary="Results of the validation checks run on the last load")
def checks():
    return _data()["checks"]


@app.get("/api/scenarios")
def scenarios():
    return _data()["scenarios"]


@app.get("/api/evidence/{scenario_id}")
def evidence(scenario_id: str):
    ev = _data()["evidence"].get(scenario_id.upper())
    if ev is None:
        raise HTTPException(404, f"No scenario called {scenario_id}")
    return ev


@app.get("/api/early-warning")
def warnings(z: float = Query(2.5, gt=0, le=10)):
    if z == 2.5:
        return _data()["early_warning"]
    return early_warning(state.cursor(), z)


@app.get("/api/kpi-definitions")
def kpi_definitions():
    return KPI_DEFS


@app.get("/api/kpis", summary="KPIs for any slice: a cell, a date, a shift, or a combination")
def kpis(cell: str | None = None, date: str | None = None, shift: int | None = Query(None, ge=1, le=3)):
    k = kpi_block(state.cursor(), Scope(cell=cell, date=date, shift=shift))
    if not k:
        raise HTTPException(404, "No production was planned in that slice.")
    return k


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    model_id: str | None = Field(None, description="Leave empty to use SIGNAL_MODEL_ID")
    use_ai: bool = True


@app.post("/api/ask", summary="Ask Signal: a plain-language question, answered from the plant records with sources")
def ask_signal(req: AskRequest):
    return ask(state.cursor(), req.question.strip(), model_id=req.model_id, use_ai=req.use_ai)


@app.post("/api/admin/reload", summary="Re-read the plant data and re-run all checks (admins only)",
          dependencies=[Depends(require_admin)])
def reload():
    try:
        state.load(force=True)
    except Exception as e:  # LoadRejected keeps the previous good data live
        raise HTTPException(422, str(e)) from e
    return {"status": "reloaded", "loaded_at": state.info.loaded_at}


# ---------- Plant data uploads (admins only) ----------

XLSX_MAGIC = b"PK"  # .xlsx files are zip archives


def _missing_sheets(path: Path) -> list[str]:
    """Data sheets the live data has but the uploaded workbook lacks. Raises if it is not a readable workbook."""
    from openpyxl import load_workbook

    wb = load_workbook(path, read_only=True)
    try:
        names = set(wb.sheetnames)
    finally:
        wb.close()
    expected = [t["name"] for t in (state.data or {}).get("tables", [])]
    return [n for n in expected if n not in names]


def _rejected(name: str, kept: str, message: str, failed: list[dict]) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"status": "rejected", "file": name, "failed": failed, "kept_as": kept, "message": message},
    )


def _who(request: Request) -> str:
    user = getattr(request.state, "user", None)
    return user.email if user and user.email else "preview user (sign-in off)"


@app.post(
    "/api/admin/upload",
    summary="Upload a new plant workbook. It goes live only if all checks pass (admins only)",
    dependencies=[Depends(require_admin)],
)
def upload(request: Request, file: UploadFile):
    s = get_settings()
    if not storage.enabled():
        raise HTTPException(409, "Uploads need the S3 bucket. Set SIGNAL_S3_BUCKET in backend/.env.")
    name = file.filename or "upload.xlsx"
    if not name.lower().endswith(".xlsx"):
        raise HTTPException(400, "Please upload an Excel workbook (.xlsx) with the same sheets as the plant data.")
    limit = s.signal_max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"The file is larger than {s.signal_max_upload_mb} MB.")
    if not data.startswith(XLSX_MAGIC):
        raise HTTPException(400, "This file is not a real .xlsx workbook.")
    who = _who(request)

    if not state.upload_lock.acquire(blocking=False):
        raise HTTPException(409, "Another upload is being checked. Try again in a minute.")
    try:
        storage.INCOMING_FILE.parent.mkdir(parents=True, exist_ok=True)
        storage.INCOMING_FILE.write_bytes(data)
        stored: dict = {}

        # First, the quick test: is it a workbook, and does it have every sheet Signal needs?
        try:
            missing = _missing_sheets(storage.INCOMING_FILE)
        except Exception:
            kept = storage.put_rejected(data, name, who, "not a readable workbook")
            return _rejected(name, kept, "Signal could not open this file as an Excel workbook. The current data is still live.", [])
        if missing:
            shown = ", ".join(missing[:8]) + (f" and {len(missing) - 8} more" if len(missing) > 8 else "")
            kept = storage.put_rejected(data, name, who, f"{len(missing)} sheet(s) missing")
            return _rejected(
                name, kept, "The workbook is missing sheets Signal needs. The current data is still live.",
                [{"check": "Required sheets present", "status": "FAIL", "failures": len(missing),
                  "detail": f"Missing: {shown}."}],
            )

        def accept():
            # Runs only after every check passed: keep the file in S3 first, then close the live data.
            stored["version"] = storage.put_live(data, name, who, "all checks passed")
            state._close()

        try:
            info = build_database(storage.INCOMING_FILE, s.signal_db, before_swap=accept)
        except LoadRejected as e:
            failed = [c.as_dict() for c in e.failed]
            summary = f"{len(failed)} check(s) failed: " + ", ".join(c["check"] for c in failed)
            kept = storage.put_rejected(data, name, who, summary)
            return _rejected(name, kept, "The file failed the checks. The current data is still live.", failed)
        except Exception as e:
            if "version" in stored:  # S3 accepted it but the swap failed: reload whatever is live now
                state.load()
                raise HTTPException(500, f"The file was stored but could not be switched on: {e}") from e
            if state.con is None:  # never leave the site without data
                state.load()
            log.warning("Upload %s could not be read: %s", name, e)
            kept = storage.put_rejected(data, name, who, f"could not be read: {type(e).__name__}")
            return _rejected(
                name, kept,
                "Signal could not read the data in this workbook (a sheet may have the wrong columns). "
                "The current data is still live.", [],
            )

        # Accepted: the checked file becomes the local copy of the live version, then reopen.
        os.replace(storage.INCOMING_FILE, storage.CACHE_FILE)
        storage.mark_cached({"version": stored["version"], "uploaded-by": who, "original-name": name,
                             "checks": "all checks passed"})
        state.load()
        return {
            "status": "accepted",
            "file": name,
            "version": stored["version"],
            "tables": info.tables,
            "records": info.records,
            "checks_passed": sum(c["status"] == "PASS" for c in info.checks),
            "checks_total": len(info.checks),
            "message": "All checks passed. The dashboard and Ask Signal now use this file.",
        }
    finally:
        state.upload_lock.release()


@app.get("/api/admin/uploads", summary="The change log: every upload, accepted or rejected (admins only)",
         dependencies=[Depends(require_admin)])
def uploads():
    s = get_settings()
    if not storage.enabled():
        return {"enabled": False, "source": state.source, "history": []}
    return {
        "enabled": True,
        "bucket": s.signal_s3_bucket,
        "region": s.signal_s3_region,
        "source": state.source,
        "history": storage.history(),
    }
