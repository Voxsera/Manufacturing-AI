"""The 19 consistency checks run on every load. Any failure rejects the load.

Each check counts the records that break a rule, using SQL against the freshly
loaded tables. The rules follow the dataset guide (06_Validation and the counting
rules in 00_Read_Me). They are written per record so that a future plant delivery
(the CSV package) is checked the same way, without numbers fixed to the demo week.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import duckdb


@dataclass
class CheckResult:
    check: str
    status: str
    failures: int
    detail: str

    def as_dict(self) -> dict:
        return {"check": self.check, "status": self.status, "failures": self.failures, "detail": self.detail}


Con = duckdb.DuckDBPyConnection


def _one(con: Con, sql: str, params: list | None = None):
    return con.execute(sql, params or []).fetchone()[0]


def _data_tables(con: Con) -> list[str]:
    rows = con.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' ORDER BY 1"
    ).fetchall()
    return [r[0] for r in rows]


def _columns(con: Con, table: str) -> set[str]:
    rows = con.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'main' AND table_name = ?", [table]
    ).fetchall()
    return {r[0] for r in rows}


# ---------------------------------------------------------------- the checks


def unique_row_ids(con: Con):
    bad, n = 0, 0
    for t in _data_tables(con):
        if "record_id" not in _columns(con, t):
            bad += 1
            continue
        n += 1
        bad += _one(con, f'SELECT count(*) - count(DISTINCT record_id) + count(*) FILTER (WHERE record_id IS NULL) FROM "{t}"')
    return bad, f"record_id is present, filled and unique in all {n} tables."


def reference_integrity(con: Con):
    rels = con.execute(
        'SELECT From_Sheet, From_Field, To_Sheet, To_Field FROM guide."05_Relationships"'
    ).fetchall()
    tables = set(_data_tables(con))
    bad = 0
    for fs, ff, ts, tf in rels:
        if fs not in tables or ts not in tables or ff not in _columns(con, fs) or tf not in _columns(con, ts):
            bad += 1
            continue
        bad += _one(
            con,
            f'SELECT count(*) FROM "{fs}" f WHERE f."{ff}" IS NOT NULL '
            f'AND NOT EXISTS (SELECT 1 FROM "{ts}" t WHERE t."{tf}" = f."{ff}")',
        )
    return bad, f"All {len(rels)} documented identifier links resolve to an existing record."


def robot_configuration(con: Con):
    bad = _one(con, """
        WITH a AS (
            SELECT cell_id,
                   count(*) FILTER (WHERE process = 'SPOT') spot, count(*) FILTER (WHERE process = 'MIG') mig,
                   count(*) FILTER (WHERE process = 'LASER') laser, count(*) FILTER (WHERE process = 'HANDLING') handling
            FROM "Ref_Assets" WHERE asset_class = 'ROBOT' GROUP BY cell_id)
        SELECT count(*) FROM "Ref_Cells" c FULL JOIN a USING (cell_id)
        WHERE coalesce(a.spot, 0) IS DISTINCT FROM c.spot_robots OR coalesce(a.mig, 0) IS DISTINCT FROM c.mig_robots
           OR coalesce(a.laser, 0) IS DISTINCT FROM c.laser_robots OR coalesce(a.handling, 0) IS DISTINCT FROM c.handling_robots""")
    cells, robots, handling = con.execute(
        """SELECT (SELECT count(*) FROM "Ref_Cells"), count(*), count(*) FILTER (WHERE process = 'HANDLING')
           FROM "Ref_Assets" WHERE asset_class = 'ROBOT'"""
    ).fetchone()
    top = con.execute(
        """SELECT cell_id, count(*) n FROM "Ref_Assets" WHERE asset_class = 'ROBOT' GROUP BY 1 ORDER BY n DESC, 1 LIMIT 1"""
    ).fetchone()
    return bad, f"{cells} cells; {robots} robots; {top[1]} in {top[0]}; {handling} handling robots. Asset register matches cell setup."


def hourly_identity(con: Con):
    bad = _one(con, """SELECT count(*) FROM "Prod_Hourly_Output"
        WHERE started_qty <> first_pass_good_qty + reject_qty OR final_good_qty + scrap_qty <> started_qty
           OR final_good_qty <> first_pass_good_qty + rework_good_qty OR run_min <> planned_min - stop_min""")
    return bad, "Started = first-pass good + reject; final good + scrap = started; run = planned − stop minutes."


def orders_to_hourly(con: Con):
    bad = _one(con, """
        SELECT count(*) FROM "Prod_Orders" o LEFT JOIN (
            SELECT order_id, sum(planned_qty) p, sum(started_qty) s, sum(first_pass_good_qty) f,
                   sum(rework_good_qty) rg, sum(scrap_qty) sc, sum(final_good_qty) g
            FROM "Prod_Hourly_Output" GROUP BY 1) h USING (order_id)
        WHERE h.p IS DISTINCT FROM o.planned_qty OR h.s IS DISTINCT FROM o.started_qty
           OR h.f IS DISTINCT FROM o.first_pass_good_qty OR h.rg IS DISTINCT FROM o.rework_good_qty
           OR h.sc IS DISTINCT FROM o.scrap_qty OR h.g IS DISTINCT FROM o.final_good_qty""")
    return bad, "Every order's quantities equal the sum of its hourly production rows."


def planned_quantities(con: Con):
    bad = _one(con, """
        SELECT count(*) FROM "Plan_Daily_Cell" p
        LEFT JOIN (SELECT order_id, sum(planned_qty) q FROM "Prod_Hourly_Output" GROUP BY 1) h USING (order_id)
        WHERE h.q IS DISTINCT FROM p.planned_qty""")
    return bad, "Daily planned order quantities equal the sum of hourly targets."


def quality_dispositions(con: Con):
    bad = _one(con, """
        WITH h AS (SELECT batch_id, sum(reject_qty) r, sum(scrap_qty) s, sum(rework_good_qty) g
                   FROM "Prod_Hourly_Output" GROUP BY 1),
             d AS (SELECT batch_id, sum(rejected_qty) r FROM "QA_Defects" GROUP BY 1),
             sc AS (SELECT batch_id, sum(scrap_qty) s FROM "QA_Scrap_Dispositions" GROUP BY 1),
             rw AS (SELECT batch_id, sum(rework_good_qty) g FROM "QA_Rework_Records" GROUP BY 1)
        SELECT count(*) FROM h FULL JOIN d USING (batch_id) FULL JOIN sc USING (batch_id) FULL JOIN rw USING (batch_id)
        WHERE coalesce(d.r, 0) <> coalesce(h.r, 0) OR coalesce(sc.s, 0) <> coalesce(h.s, 0)
           OR coalesce(rw.g, 0) <> coalesce(h.g, 0)""")
    return bad, "Defect, scrap and rework records reconcile to hourly production for every batch."


def no_overlapping_stops(con: Con):
    bad = _one(con, """
        SELECT count(*) FROM "Prod_Stoppages" a JOIN "Prod_Stoppages" b
          ON a.cell_id = b.cell_id AND a.record_id < b.record_id
         AND a.start_at < b.end_at AND b.start_at < a.end_at""")
    return bad, "No two stops overlap in one cell."


def downtime_to_hourly(con: Con):
    bad = _one(con, """
        WITH s AS (SELECT shift_key, cell_id, sum(duration_min) m FROM "Prod_Stoppages" GROUP BY ALL),
             h AS (SELECT shift_key, cell_id, sum(stop_min) m FROM "Prod_Hourly_Output" GROUP BY ALL)
        SELECT count(*) FROM s FULL JOIN h USING (shift_key, cell_id) WHERE coalesce(s.m, 0) <> coalesce(h.m, 0)""")
    return bad, "Each cell stop is fully represented in the hourly loss minutes of its shift."


def shift_gauge_coverage(con: Con):
    # The required number per shift is the plan's usual count (characteristics x samples);
    # every scheduled shift must have exactly that many start and end results.
    sql = """
        WITH s AS (SELECT shift_key, count(*) n FROM "QA_Start_Shift_Gauges" WHERE check_phase = 'START' GROUP BY 1),
             e AS (SELECT shift_key, count(*) n FROM "QA_End_Shift_Gauges" WHERE check_phase = 'END' GROUP BY 1),
             req AS (SELECT coalesce(mode(n), 1) n FROM s)
        SELECT {select} FROM "Ref_Shift_Calendar" k LEFT JOIN s USING (shift_key) LEFT JOIN e USING (shift_key), req
        {where}"""
    bad = _one(con, sql.format(select="count(*)", where="WHERE coalesce(s.n, 0) <> req.n OR coalesce(e.n, 0) <> req.n"))
    n = _one(con, sql.format(select="any_value(req.n)", where=""))
    return bad, f"Every scheduled cell shift has {n} start and {n} end results; retests are additional."


def gauge_classification(con: Con):
    bad = 0
    for t in ("QA_Start_Shift_Gauges", "QA_End_Shift_Gauges", "QA_InProcess_Dimensions"):
        bad += _one(con, f"""SELECT count(*) FROM "{t}" WHERE result IS DISTINCT FROM
            CASE WHEN actual_mm BETWEEN lower_limit_mm AND upper_limit_mm THEN 'PASS' ELSE 'FAIL' END""")
    return bad, "Every gauge result matches its stated limits (PASS inside, FAIL outside)."


def materials_issue_consumption(con: Con):
    bad = _one(con, """
        WITH i AS (SELECT order_id, material_id, sum(issued_qty) q FROM "Materials_Issues" GROUP BY ALL),
             r AS (SELECT order_id, material_id, sum(returned_qty) q FROM "Materials_Returns" GROUP BY ALL),
             k AS (SELECT order_id, material_id, sum(consumed_qty) q FROM "Materials_Consumption" GROUP BY ALL)
        SELECT count(*) FROM i FULL JOIN r USING (order_id, material_id) FULL JOIN k USING (order_id, material_id)
        WHERE coalesce(i.q, 0) - coalesce(r.q, 0) <> coalesce(k.q, 0)""")
    bad += _one(con, """
        SELECT count(*) FROM "Materials_Consumption" mc
        LEFT JOIN "Prod_Orders" o USING (order_id)
        LEFT JOIN "Ref_BOM" b ON b.product_id = mc.product_id AND b.material_id = mc.material_id
        WHERE mc.started_qty IS DISTINCT FROM o.started_qty OR mc.qty_per_unit IS DISTINCT FROM b.qty_per_unit
           OR mc.consumed_qty <> mc.started_qty * mc.qty_per_unit""")
    return bad, "Issued minus returned equals BOM-based consumption per order and material."


INVENTORIES = [
    ("Materials_Inventory", "material_id", "opening_qty + receipts_qty - issues_qty + returns_qty"),
    ("Crib_Daily_Inventory", "spare_part_id, bin_id", "opening_qty + receipts_qty - issues_qty + returns_qty"),
    ("Warehouse_FG_Inventory", "product_id", "opening_qty + produced_good_qty - shipped_qty"),
]


def inventory_nonnegative(con: Con):
    bad = sum(_one(con, f'SELECT count(*) FROM "{t}" WHERE closing_qty < 0') for t, _, _ in INVENTORIES)
    return bad, "Material, spare-part and finished-goods closing balances are never negative."


def inventory_continuity(con: Con):
    bad = 0
    for t, key, flow in INVENTORIES:
        bad += _one(con, f"""SELECT count(*) FROM (
            SELECT opening_qty, lag(closing_qty) OVER (PARTITION BY {key} ORDER BY date) prev FROM "{t}")
            WHERE prev IS NOT NULL AND prev <> opening_qty""")
        bad += _one(con, f'SELECT count(*) FROM "{t}" WHERE closing_qty <> {flow}')
    return bad, "Next-day opening equals prior-day closing, and closing = opening + in − out, for every item."


def staffing_attendance(con: Con):
    bad = _one(con, """
        WITH s AS (SELECT date, shift, employee_id, sum(worked_hours) h FROM "Prod_Shift_Staffing" GROUP BY ALL)
        SELECT count(*) FROM s LEFT JOIN "HR_Attendance" a USING (date, shift, employee_id)
        WHERE a.worked_hours IS DISTINCT FROM s.h""")
    return bad, "Every production assignment has matching worked attendance hours."


def order_release_quantity(con: Con):
    bad = _one(con, """
        SELECT count(*) FROM "Prod_Orders" o LEFT JOIN "QA_Final_Inspection" f USING (order_id)
        WHERE f.accepted_qty IS DISTINCT FROM o.final_good_qty""")
    return bad, "Final inspection accepted quantity equals each order's final-good quantity."


def calendar_coverage(con: Con):
    bad = _one(con, """
        WITH h AS (SELECT shift_key, count(*) n, sum(planned_min) pm FROM "Prod_Hourly_Output" GROUP BY 1)
        SELECT count(*) FROM "Ref_Shift_Calendar" k LEFT JOIN h USING (shift_key)
        WHERE coalesce(h.n, 0) <> k.scheduled_min / 60 OR coalesce(h.pm, 0) <> k.planned_production_min""")
    for t, key, _ in INVENTORIES:  # every item has a balance on every inventory date
        bad += _one(con, f"""SELECT (SELECT count(*) FROM (SELECT DISTINCT {key} FROM "{t}"))
                                  * (SELECT count(DISTINCT date) FROM "{t}") - (SELECT count(*) FROM "{t}")""")
    shifts, hours, days = con.execute("""SELECT (SELECT count(*) FROM "Ref_Shift_Calendar"),
        (SELECT count(*) FROM "Prod_Hourly_Output"), (SELECT count(DISTINCT date) FROM "Materials_Inventory")""").fetchone()
    return bad, f"{shifts} cell shifts and {hours} hourly rows; {days} daily inventory dates for every item."


def chronology(con: Con):
    checks = [
        """SELECT count(*) FROM "Prod_Stoppages" WHERE start_at > end_at
           OR duration_min <> datediff('minute', start_at, end_at)""",
        """SELECT count(*) FROM "Maint_Breakdown_Repairs" WHERE NOT (reported_at <= response_at
           AND response_at <= repair_start_at AND repair_start_at <= restored_at)""",
        """SELECT count(*) FROM "Maint_Breakdown_Repairs" r JOIN "Prod_Stoppages" s ON r.stop_id = s.record_id
           WHERE r.reported_at < s.start_at OR r.restored_at > s.end_at""",
        """SELECT count(*) FROM "Warehouse_Putaway" p JOIN "Warehouse_Receiving" r ON p.receipt_id = r.record_id
           WHERE p.putaway_at < r.received_at""",
        """SELECT count(*) FROM "Log_Shipments" WHERE departed_at > delivered_at""",
    ]
    return sum(_one(con, c) for c in checks), "Stop, repair, receipt and shipment times are in the right order."


def all_sheets_populated(con: Con):
    expected = con.execute('SELECT Sheet_Name, Record_Count FROM guide."01_Sheet_Map"').fetchall()
    tables = set(_data_tables(con))
    bad = 0
    for name, count in expected:
        if name not in tables:
            bad += 1
            continue
        n = _one(con, f'SELECT count(*) FROM "{name}"')
        bad += int(n == 0 or n != count)
    bad += len(tables - {e[0] for e in expected})  # unexpected extra tables
    return bad, f"All {len(expected)} listed tables exist, contain data and match their stated record counts."


CHECKS: list[tuple[str, Callable[[Con], tuple[int, str]]]] = [
    ("Unique row IDs", unique_row_ids),
    ("Reference integrity", reference_integrity),
    ("Robot configuration", robot_configuration),
    ("Hourly production identity", hourly_identity),
    ("Orders to hourly production", orders_to_hourly),
    ("Planned quantities", planned_quantities),
    ("Quality dispositions", quality_dispositions),
    ("No overlap in cell stops", no_overlapping_stops),
    ("Downtime to hourly loss", downtime_to_hourly),
    ("Shift gauge coverage", shift_gauge_coverage),
    ("Gauge classification", gauge_classification),
    ("Materials issue and consumption", materials_issue_consumption),
    ("Inventory nonnegative", inventory_nonnegative),
    ("Inventory continuity", inventory_continuity),
    ("Staffing and attendance", staffing_attendance),
    ("Order release quantity", order_release_quantity),
    ("Required calendar coverage", calendar_coverage),
    ("Chronology", chronology),
    ("All departmental sheets populated", all_sheets_populated),
]


def run_checks(con: Con) -> list[CheckResult]:
    results = []
    for name, fn in CHECKS:
        try:
            failures, detail = fn(con)
        except duckdb.Error as e:  # a missing table or column is itself a failure
            failures, detail = 1, f"Could not run: {e}"
        results.append(CheckResult(name, "PASS" if failures == 0 else "FAIL", int(failures), detail))
    return results
