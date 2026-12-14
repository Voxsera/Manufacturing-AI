import json
import os

import pytest

# Tests always read the workbook on this computer (never S3) into their own database file,
# so they can run while the real backend is running and never touch the live data.
os.environ["SIGNAL_S3_BUCKET"] = ""
os.environ["SIGNAL_DB"] = str(__import__("pathlib").Path(__file__).resolve().parent.parent / "signal.test.duckdb")

from signal_api.config import REPO_DIR, get_settings
from signal_api.loader import open_database


@pytest.fixture(scope="session")
def settings():
    s = get_settings()
    if not s.signal_workbook.exists():
        pytest.skip(f"Plant workbook not found at {s.signal_workbook}")
    return s


@pytest.fixture(scope="session")
def db(settings):
    con, info = open_database(settings.signal_workbook, settings.signal_db)
    yield con, info
    con.close()


@pytest.fixture
def con(db):
    return db[0].cursor()


@pytest.fixture(scope="session")
def reference_snapshot():
    """The numbers the frontend shows today, computed independently by data/build_snapshot.py."""
    return json.loads((REPO_DIR / "web" / "src" / "data" / "snapshot.json").read_text(encoding="utf-8"))
