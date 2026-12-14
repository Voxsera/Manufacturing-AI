"""Build every data set the frontend shows, straight from DuckDB.

The output has the same shape as web/src/data/snapshot.json (written by
data/build_snapshot.py), so the screens can switch to the API without changing.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

import duckdb

from .config import Settings
from .early_warning import early_warning
from .kpis import Scope, kpi_block, plant_extras
from .loader import LoadInfo

Con = duckdb.DuckDBPyConnection


def _fmt(v):
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d %H:%M")
    if isinstance(v, date):
        return v.strftime("%Y-%m-%d %H:%M")
    return v


def rows(con: Con, sql: str, params: list | None = None) -> list[dict]:
    """Run a query and return plain dicts (timestamps as 'YYYY-MM-DD HH:MM')."""
    cur = con.execute(sql, params or [])
    cols = [d[0] for d in cur.description]
    return [{c: _fmt(v) for c, v in zip(cols, r)} for r in cur.fetchall()]


def production_dates(con: Con) -> list[str]:
    return [r[0].strftime("%Y-%m-%d") for r in con.execute("SELECT DISTINCT date FROM calc.hourly ORDER BY 1").fetchall()]


def block(con: Con, **scope) -> dict:
    return kpi_block(con, Scope(**scope))


def meta(con: Con, settings: Settings, info: LoadInfo) -> dict:
    week_start, week_end = con.execute(
        'SELECT CAST(min(date) AS DATE), CAST(max(date) AS DATE) FROM "Materials_Inventory"').fetchone()
    robots, cells = con.execute("""SELECT (SELECT count(*) FROM "Ref_Assets" WHERE asset_class = 'ROBOT'),
                                          (SELECT count(*) FROM "Ref_Cells")""").fetchone()
    return {
        "plant": settings.signal_plant_name,
        "dataset": settings.signal_dataset_name,
        "week_start": str(week_start),
        "week_end": str(week_end),
        "timezone": settings.signal_timezone,
        "production_dates": production_dates(con),
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "loaded_at": info.loaded_at,
        "tables": info.tables,
        "records": info.records,
        "robots": int(robots),
        "cells": int(cells),
    }


def plant(con: Con) -> dict:
    out = {"all": block(con), "1": block(con, shift=1), "2": block(con, shift=2)}
    out["all"].update(plant_extras(con))
    return out


def daily(con: Con) -> list[dict]:
    out = []
    for d in production_dates(con):
        row = {"date": d}
        for key, shift in (("all", None), ("1", 1), ("2", 2)):
            b = block(con, date=d, shift=shift)
            if b:
                row[key] = b
        out.append(row)
    return out


def _cell_shifts(con: Con, cell_id: str) -> list[dict]:
    hours = con.execute("""
        SELECT shift_key, date, shift, product_id, hour_start, planned_qty, final_good_qty, scrap_qty, stop_min
        FROM calc.hourly WHERE cell_id = ? ORDER BY shift_key, hour_start""", [cell_id]).fetchall()
    shifts: dict[str, dict] = {}
    for sk, d, sh, prod, hs, planned, good, scrap, stop in hours:
        s = shifts.setdefault(sk, {"shift_key": sk, "date": d.strftime("%Y-%m-%d"), "shift": int(sh),
                                   "product_id": prod, "hours": []})
        s["hours"].append({"hour": hs.strftime("%H:%M"), "planned": int(planned), "good": int(good),
                           "scrap": int(scrap), "stop_min": int(stop)})
    return list(shifts.values())


def cells(con: Con, cell_id: str | None = None) -> list[dict]:
    dates = production_dates(con)
    where = "WHERE c.cell_id = ?" if cell_id else ""
    ref = rows(con, f"""
        SELECT c.cell_id AS id, c.cell_name AS name,
               (SELECT count(*) FROM "Ref_Assets" a WHERE a.cell_id = c.cell_id AND a.asset_class = 'ROBOT') AS robots,
               c.spot_robots AS spot, c.mig_robots AS mig, c.laser_robots AS laser, c.handling_robots AS handling,
               c.standard_operators AS operators, c.base_cycle_sec
        FROM "Ref_Cells" c {where} ORDER BY c.record_id""", [cell_id] if cell_id else [])
    out = []
    for c in ref:
        heat = []
        for d in dates:
            b = block(con, cell=c["id"], date=d)
            heat.append({"date": d, "oee": b.get("oee"), "downtime_min": b.get("downtime_min")})
        out.append({**{k: (int(v) if isinstance(v, int) else v) for k, v in c.items()},
                    "kpis": block(con, cell=c["id"]), "heat": heat, "shifts": _cell_shifts(con, c["id"])})
    return out


def pareto(con: Con) -> list[dict]:
    return rows(con, """
        SELECT reason, CAST(sum(duration_min) AS INTEGER) AS minutes, CAST(count(*) AS INTEGER) AS stops
        FROM calc.stops GROUP BY reason ORDER BY minutes DESC, reason""")


def events(con: Con) -> list[dict]:
    ev = rows(con, """
        SELECT record_id AS id, strftime(start_at, '%Y-%m-%d %H:%M') AS at, cell_id AS cell, asset_id AS asset,
               'stop' AS type, reason, CAST(duration_min AS INTEGER) AS minutes, scenario_id AS scenario
        FROM calc.stops ORDER BY record_id""")
    ev += rows(con, """
        SELECT * FROM (
          SELECT record_id AS id, strftime(checked_at, '%Y-%m-%d %H:%M') AS at, cell_id AS cell, gauge_id AS asset,
                 'gauge_fail' AS type, characteristic || ' ' || actual_mm || ' mm (limit ' || upper_limit_mm || ' mm)' AS reason,
                 NULL AS minutes, NULL AS scenario
          FROM "QA_Start_Shift_Gauges" WHERE result = 'FAIL' AND check_phase = 'START'
          UNION ALL
          SELECT record_id, strftime(checked_at, '%Y-%m-%d %H:%M'), cell_id, gauge_id, 'gauge_fail',
                 characteristic || ' ' || actual_mm || ' mm (limit ' || upper_limit_mm || ' mm)', NULL, NULL
          FROM "QA_End_Shift_Gauges" WHERE result = 'FAIL' AND check_phase = 'END') ORDER BY id""")
    ev += rows(con, """
        SELECT record_id AS id, strftime(start_at, '%Y-%m-%d %H:%M') AS at, cell_id AS cell, material_id AS asset,
               'shortage' AS type, 'Line-side shortage, ' || short_qty || ' pcs' AS reason, NULL AS minutes, NULL AS scenario
        FROM "Materials_Shortages" ORDER BY record_id""")
    ev.sort(key=lambda e: e["at"], reverse=True)
    return ev


def tables(con: Con) -> list[dict]:
    return rows(con, """
        SELECT Sheet_Name AS name, Department AS department, One_Row_Represents AS row_meaning,
               Purpose_Relevance AS purpose, Process_Stage AS stage, CAST(Record_Count AS INTEGER) AS rows
        FROM guide."01_Sheet_Map" """)


def scenarios(con: Con) -> list[dict]:
    return rows(con, """
        SELECT Scenario_ID AS id, strftime(CAST(Date AS DATE), '%Y-%m-%d') AS date, Cell AS cell,
               CAST(Shift AS INTEGER) AS shift, Reason AS reason, CAST(Stop_Minutes AS INTEGER) AS minutes,
               Asset AS asset, Cause AS cause, Action AS action, Stop_Record AS stop_id
        FROM guide."07_Scenario_Notes" ORDER BY Scenario_ID""")


def evidence_for(con: Con, s: dict) -> dict:
    """The linked records behind one documented stop (used by Ask Signal as its sources)."""
    sid = s["stop_id"]
    st = rows(con, """SELECT record_id, cell_id, asset_id, start_at, end_at, duration_min, reason, shift_key
                      FROM "Prod_Stoppages" WHERE record_id = ?""", [sid])
    shift_key = st[0].pop("shift_key")
    for r in st[1:]:
        r.pop("shift_key")
    ev: dict = {"stop": st}
    fault = rows(con, """SELECT record_id, fault_code, description, occurred_at, reset_at
                         FROM "Maint_Errors" WHERE stop_id = ? ORDER BY record_id""", [sid])
    if fault:
        ev["fault"] = fault
    repair = rows(con, """SELECT record_id, wo_id, technician_id, reported_at, response_at, restored_at,
                                 confirmed_cause, corrective_action
                          FROM "Maint_Breakdown_Repairs" WHERE stop_id = ? ORDER BY record_id""", [sid])
    if repair:
        ev["repair"] = repair
        wo = repair[0]["wo_id"]
        ev["parts"] = rows(con, """SELECT record_id, spare_part_id, qty, issue_cost_usd FROM "Crib_Parts_Issues"
                                   WHERE wo_id = ? ORDER BY record_id""", [wo])
        ev["labour"] = rows(con, """SELECT record_id, employee_id, hours, labor_cost_usd FROM "Maint_Labor"
                                    WHERE wo_id = ? ORDER BY record_id""", [wo])
        readings = rows(con, """
            SELECT r.record_id, r.sample_at, r.motor_temp_c, r.motor_load_pct, r.coolant_flow_lpm, r.air_pressure_bar
            FROM "Maint_Condition_Readings" r, "Prod_Stoppages" p
            WHERE p.record_id = ? AND r.asset_id = ? AND CAST(r.sample_at AS DATE) = CAST(p.start_at AS DATE)
              AND r.sample_at <= p.start_at
            ORDER BY r.sample_at, r.record_id""", [sid, s["asset"]])
        if readings:
            ev["readings_before_stop"] = readings
    shortage = rows(con, """SELECT record_id, material_id, short_qty, location, cause, start_at, end_at
                            FROM "Materials_Shortages" WHERE stop_id = ? ORDER BY record_id""", [sid])
    if shortage:
        ev["shortage"] = shortage
        ev["warehouse_stock"] = rows(con, """
            SELECT record_id, material_id, opening_qty, receipts_qty, issues_qty, closing_qty FROM "Materials_Inventory"
            WHERE material_id = ? AND CAST(date AS DATE) = CAST(? AS DATE) ORDER BY record_id""",
            [shortage[0]["material_id"], s["date"]])
    if s["reason"] == "QUALITY_HOLD":
        ev["gauge"] = rows(con, """
            SELECT record_id, checked_at, characteristic, upper_limit_mm, actual_mm, result, check_phase
            FROM "QA_Start_Shift_Gauges" WHERE shift_key = ? AND (result = 'FAIL' OR check_phase = 'RETEST')
            ORDER BY record_id""", [shift_key])
        ev["hold"] = rows(con, """SELECT record_id, hold_at, released_at, held_qty, reason FROM "QA_Material_Holds"
                                  WHERE cell_id = ? ORDER BY record_id""", [s["cell"]])
        ev["tool_repair"] = rows(con, """SELECT record_id, fixture_id, symptom, action, start_at, end_at FROM "Tool_Repairs"
                                         WHERE stop_id = ? ORDER BY record_id""", [sid])
        ev["adjustment"] = rows(con, """SELECT record_id, feature, before_offset_mm, after_offset_mm, adjusted_at
                                        FROM "Tool_Fixture_Adjustments" WHERE cell_id = ? ORDER BY record_id""", [s["cell"]])
    ev["fg_inventory"] = rows(con, """
        SELECT record_id, product_id, opening_qty, produced_good_qty, shipped_qty, closing_qty FROM "Warehouse_FG_Inventory"
        WHERE starts_with(product_id, ?) AND CAST(date AS DATE) = CAST(? AS DATE) ORDER BY record_id""", [s["cell"], s["date"]])
    planned, good, stop = con.execute("""SELECT sum(planned_qty), sum(final_good_qty), sum(stop_min)
                                         FROM calc.hourly WHERE shift_key = ?""", [shift_key]).fetchone()
    ev["shift_output"] = {"planned_qty": int(planned), "final_good_qty": int(good), "stop_min": int(stop)}
    return ev


def evidence(con: Con) -> dict:
    return {s["id"]: evidence_for(con, s) for s in scenarios(con)}


def full_snapshot(con: Con, settings: Settings, info: LoadInfo) -> dict:
    return {
        "meta": meta(con, settings, info),
        "plant": plant(con),
        "daily": daily(con),
        "cells": cells(con),
        "pareto": pareto(con),
        "events": events(con),
        "tables": tables(con),
        "checks": info.checks,
        "scenarios": scenarios(con),
        "evidence": evidence(con),
        "early_warning": early_warning(con),
    }
