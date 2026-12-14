"""Load the plant's tables into DuckDB and refuse the load if any validation check fails.

Source formats:
  * the BIW workbook (.xlsx): 188 data sheets plus 8 guide sheets (names starting with two digits)
  * later: a folder of CSV files, one per table, with the same names (guide tables optional)

Data tables go into the main schema under their own names (Prod_Hourly_Output, ...).
Guide sheets go into the "guide" schema (guide."01_Sheet_Map", ...).

The load is built in a temporary file and only replaces the live database once all
19 checks pass, so a bad delivery can never overwrite good data.
"""
from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import duckdb
import pandas as pd

from .checks import CheckResult, run_checks

LOADER_VERSION = "1"  # bump to force a rebuild when the loading logic changes


class LoadRejected(Exception):
    """Raised when the source data fails one or more validation checks."""

    def __init__(self, failed: list[CheckResult]):
        self.failed = failed
        names = ", ".join(f"{c.check} ({c.failures})" for c in failed)
        super().__init__(f"Load rejected: {len(failed)} validation check(s) failed: {names}")


@dataclass
class LoadInfo:
    source: str
    fingerprint: str
    loaded_at: str
    tables: int
    records: int
    checks: list[dict]


def _is_guide(name: str) -> bool:
    return name[:2].isdigit()


def _fingerprint(src: Path) -> str:
    h = hashlib.sha256(LOADER_VERSION.encode())
    files = sorted(src.glob("*.csv")) if src.is_dir() else [src]
    for f in files:
        st = f.stat()
        h.update(f"{f.name}:{st.st_size}:{st.st_mtime_ns}".encode())
    return h.hexdigest()[:16]


def _read_source(src: Path) -> dict[str, pd.DataFrame]:
    if src.is_dir():
        return {f.stem: pd.read_csv(f, dtype={"record_id": str}) for f in sorted(src.glob("*.csv"))}
    return pd.read_excel(src, sheet_name=None)


def _clean(df: pd.DataFrame) -> pd.DataFrame:
    """Plain Python objects for text columns so DuckDB stores them as VARCHAR."""
    df = df.copy()
    for col in df.columns:
        if pd.api.types.is_string_dtype(df[col]) and not pd.api.types.is_datetime64_any_dtype(df[col]):
            df[col] = df[col].astype(object).where(df[col].notna(), None)
    return df


def _create_views(con: duckdb.DuckDBPyConnection) -> None:
    """Helper views used by the KPI engine (the source tables stay untouched)."""
    con.execute("CREATE SCHEMA calc")
    con.execute("""CREATE VIEW calc.hourly AS
        SELECT * REPLACE (CAST(date AS DATE) AS date) FROM "Prod_Hourly_Output" """)
    con.execute("""CREATE VIEW calc.stops AS
        SELECT * REPLACE (CAST(date AS DATE) AS date), CAST(split_part(shift_key, '-', 4) AS INTEGER) AS shift
        FROM "Prod_Stoppages" """)


def build_database(src: Path, db_path: Path, before_swap: Callable[[], None] | None = None) -> LoadInfo:
    """Read the source, write a fresh DuckDB file, run the checks, then swap it in."""
    sheets = _read_source(src)
    tmp = db_path.with_suffix(".loading.duckdb")
    tmp.unlink(missing_ok=True)
    con = duckdb.connect(str(tmp))
    try:
        con.execute("CREATE SCHEMA guide")
        for name, df in sheets.items():
            df = _clean(df)
            target = f'guide."{name}"' if _is_guide(name) else f'"{name}"'
            con.register("incoming", df)
            con.execute(f"CREATE TABLE {target} AS SELECT * FROM incoming")
            con.unregister("incoming")

        _create_views(con)
        results = run_checks(con)
        failed = [r for r in results if r.status != "PASS"]
        if failed:
            raise LoadRejected(failed)

        data_tables = [n for n in sheets if not _is_guide(n)]
        info = LoadInfo(
            source=str(src),
            fingerprint=_fingerprint(src),
            loaded_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            tables=len(data_tables),
            records=int(sum(len(sheets[n]) for n in data_tables)),
            checks=[r.as_dict() for r in results],
        )
        con.execute("CREATE TABLE guide._load_info (info VARCHAR)")
        con.execute("INSERT INTO guide._load_info VALUES (?)", [json.dumps(info.__dict__)])
        con.close()
    except BaseException:
        con.close()
        tmp.unlink(missing_ok=True)
        raise

    if before_swap:
        before_swap()  # e.g. close the live connection; Windows cannot replace an open file
    os.replace(tmp, db_path)
    return info


def read_load_info(con: duckdb.DuckDBPyConnection) -> LoadInfo | None:
    try:
        row = con.execute("SELECT info FROM guide._load_info").fetchone()
    except duckdb.Error:
        return None
    return LoadInfo(**json.loads(row[0])) if row else None


def open_database(
    src: Path, db_path: Path, force: bool = False, before_swap: Callable[[], None] | None = None
) -> tuple[duckdb.DuckDBPyConnection, LoadInfo]:
    """Open the live database read-only, rebuilding it first if the source changed.

    If the rebuild is rejected, LoadRejected is raised and the existing database is left as it was.
    """
    if not src.exists():
        raise FileNotFoundError(f"Plant data not found: {src}")
    if db_path.exists() and not force:
        con = duckdb.connect(str(db_path), read_only=True)
        info = read_load_info(con)
        if info and info.fingerprint == _fingerprint(src):
            return con, info
        con.close()
    build_database(src, db_path, before_swap)
    con = duckdb.connect(str(db_path), read_only=True)
    return con, read_load_info(con)
