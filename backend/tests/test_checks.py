"""The 19 validation checks: all pass on the real data, and a broken delivery is rejected."""
import duckdb
import pytest

from signal_api import loader
from signal_api.checks import CHECKS, run_checks
from signal_api.loader import LoadRejected, build_database


def test_there_are_19_checks():
    assert len(CHECKS) == 19


def test_all_checks_pass_on_the_plant_data(con):
    results = run_checks(con)
    failed = [(r.check, r.failures, r.detail) for r in results if r.status != "PASS"]
    assert failed == []


def test_load_info_records_the_checks(db):
    _, info = db
    assert info.tables == 188
    assert info.records == 36097
    assert len(info.checks) == 19 and all(c["status"] == "PASS" for c in info.checks)


def _copy_of(db) -> duckdb.DuckDBPyConnection:
    """An in-memory copy of the live database that a test may damage."""
    con = duckdb.connect()
    path = db[0].execute("SELECT path FROM duckdb_databases() WHERE NOT internal LIMIT 1").fetchone()[0]
    con.execute(f"ATTACH '{path}' AS live (READ_ONLY)")
    con.execute("COPY FROM DATABASE live TO memory")
    con.execute("DETACH live")
    return con


@pytest.mark.parametrize(
    "damage, check",
    [
        ('UPDATE "Prod_Hourly_Output" SET scrap_qty = scrap_qty + 1 WHERE record_id = (SELECT min(record_id) FROM "Prod_Hourly_Output")',
         "Hourly production identity"),
        # stretch C01's Tuesday stop to the end of the week, so it overlaps C01's later stops
        ('UPDATE "Prod_Stoppages" SET end_at = TIMESTAMP \'2026-09-07 00:00\' WHERE record_id = \'Prod_Stoppages-00006\'',
         "No overlap in cell stops"),
        ('UPDATE "QA_End_Shift_Gauges" SET result = \'FAIL\' WHERE record_id = (SELECT min(record_id) FROM "QA_End_Shift_Gauges")',
         "Gauge classification"),
        ('UPDATE "Materials_Inventory" SET closing_qty = -5 WHERE record_id = (SELECT min(record_id) FROM "Materials_Inventory")',
         "Inventory nonnegative"),
        ('UPDATE "Prod_Stoppages" SET asset_id = \'NO-SUCH-ROBOT\' WHERE record_id = \'Prod_Stoppages-00006\'',
         "Reference integrity"),
        ('DELETE FROM "QA_Final_Inspection" WHERE record_id = (SELECT min(record_id) FROM "QA_Final_Inspection")',
         "Order release quantity"),
    ],
)
def test_damaged_data_fails_the_right_check(db, damage, check):
    con = _copy_of(db)
    con.execute(damage)
    results = {r.check: r for r in run_checks(con)}
    assert results[check].status == "FAIL", results[check]
    con.close()


def test_a_failing_load_is_rejected_and_keeps_the_live_database(db, tmp_path, monkeypatch):
    con = _copy_of(db)
    sheets = {}
    for (name,) in con.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'").fetchall():
        sheets[name] = con.execute(f'SELECT * FROM "{name}"').df()
    for (name,) in con.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'guide' AND table_name <> '_load_info'").fetchall():
        sheets[name] = con.execute(f'SELECT * FROM guide."{name}"').df()
    con.close()
    sheets["Prod_Hourly_Output"].loc[0, "started_qty"] += 7  # break the production identity

    monkeypatch.setattr(loader, "_read_source", lambda src: sheets)
    target = tmp_path / "live.duckdb"
    target.write_bytes(b"previous good database")
    with pytest.raises(LoadRejected) as err:
        build_database(tmp_path, target)
    assert "Hourly production identity" in str(err.value)
    assert target.read_bytes() == b"previous good database"
    assert not (tmp_path / "live.loading.duckdb").exists()
