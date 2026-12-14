"""KPI engine. Every KPI is calculated in SQL from the plant's own records.

Definitions (same as the frontend's KPI_DEFS in web/src/lib/data.ts):
  Availability    = run_min / planned_min                          (Prod_Hourly_Output)
  Performance     = sum(ideal_cycle_sec * started_qty) / 60 / run_min
  Quality (FPY)   = first_pass_good_qty / started_qty
  OEE             = Availability x Performance x Quality
  Scrap rate      = scrap_qty / started_qty
  Rework rate     = rework_good_qty / started_qty
  Plan attainment = final_good_qty / planned_qty
  Downtime        = sum(Prod_Stoppages.duration_min)   (cell stops; machine alarms are not stops)
  MTTR            = mean(restored_at - reported_at)    (Maint_Breakdown_Repairs linked to those stops)
  MTBF            = run_min / number of breakdowns
"""
from __future__ import annotations

from dataclasses import dataclass

import duckdb

# Default targets: common automotive benchmarks, editable per plant later (Admin).
KPI_DEFS = [
    {"key": "oee", "label": "OEE", "short": "Overall equipment effectiveness",
     "formula": "Availability × Performance × Quality", "tables": "Prod_Hourly_Output, Ref_Shift_Calendar",
     "target": 0.85, "direction": "higher", "format": "pct", "field": "oee"},
    {"key": "availability", "label": "Availability", "short": "Run time ÷ planned production time",
     "formula": "run_min ÷ planned_min", "tables": "Prod_Hourly_Output, Prod_Stoppages",
     "target": 0.9, "direction": "higher", "format": "pct", "field": "availability"},
    {"key": "performance", "label": "Performance", "short": "Ideal cycle time × units started ÷ run time",
     "formula": "Σ(ideal_cycle_sec × started_qty) ÷ 60 ÷ run_min", "tables": "Prod_Hourly_Output, Ref_Products",
     "target": 0.95, "direction": "higher", "format": "pct", "field": "performance"},
    {"key": "quality", "label": "First-pass yield", "short": "Good first time ÷ units started",
     "formula": "first_pass_good_qty ÷ started_qty", "tables": "Prod_Hourly_Output",
     "target": 0.99, "direction": "higher", "format": "pct", "field": "quality"},
    {"key": "plan_attainment", "label": "Plan attainment", "short": "Final good units ÷ planned units",
     "formula": "final_good_qty ÷ planned_qty", "tables": "Prod_Hourly_Output, Plan_Daily_Cell",
     "target": 0.98, "direction": "higher", "format": "pct", "field": "plan_attainment"},
    {"key": "scrap_rate", "label": "Scrap rate", "short": "Scrapped units ÷ units started",
     "formula": "scrap_qty ÷ started_qty", "tables": "Prod_Hourly_Output, QA_Scrap_Dispositions",
     "target": 0.01, "direction": "lower", "format": "pct", "field": "scrap_rate"},
    {"key": "downtime", "label": "Downtime", "short": "Cell stop minutes (alarms are not stops)",
     "formula": "Σ Prod_Stoppages.duration_min", "tables": "Prod_Stoppages",
     "target": 0.02, "direction": "lower", "format": "min", "field": "downtime_min"},
    {"key": "mttr", "label": "MTTR", "short": "Mean time to restore after a breakdown",
     "formula": "mean(restored_at − reported_at)", "tables": "Maint_Breakdown_Repairs",
     "target": 15, "direction": "lower", "format": "min", "field": "mttr_min"},
]


def r4(v):
    return None if v is None else round(float(v), 4)


@dataclass
class Scope:
    """Which slice of the plant to measure. Empty = the whole week, all cells, both shifts."""
    cell: str | None = None
    date: str | None = None  # YYYY-MM-DD
    shift: int | None = None
    shift_key: str | None = None

    def where(self) -> tuple[str, list]:
        parts, params = [], []
        for col, val in (("cell_id", self.cell), ("date", self.date), ("shift", self.shift), ("shift_key", self.shift_key)):
            if val is not None:
                parts.append(f"{col} = ?")
                params.append(val)
        return (" AND ".join(parts) or "TRUE"), params


PROD_SQL = """
SELECT sum(planned_min) AS planned_min, sum(run_min) AS run_min, sum(started_qty) AS started_qty,
       sum(planned_qty) AS planned_qty, sum(final_good_qty) AS final_good_qty, sum(scrap_qty) AS scrap_qty,
       sum(run_min) / sum(planned_min)                                   AS availability,
       sum(ideal_cycle_sec * started_qty) / 60.0 / sum(run_min)           AS performance,
       sum(first_pass_good_qty) / sum(started_qty)                        AS quality,
       sum(scrap_qty) / sum(started_qty)                                  AS scrap_rate,
       sum(rework_good_qty) / sum(started_qty)                            AS rework_rate,
       sum(final_good_qty) / sum(planned_qty)                             AS plan_attainment
FROM calc.hourly WHERE {where}
"""

STOP_SQL = """
WITH s AS (SELECT record_id, duration_min FROM calc.stops WHERE {where}),
     r AS (SELECT * FROM "Maint_Breakdown_Repairs" WHERE stop_id IN (SELECT record_id FROM s))
SELECT (SELECT coalesce(sum(duration_min), 0) FROM s) AS downtime_min,
       (SELECT count(*) FROM s)                       AS stops,
       (SELECT count(*) FROM r)                       AS breakdowns,
       (SELECT avg(epoch(restored_at) - epoch(reported_at)) / 60.0 FROM r) AS mttr_min
"""


def kpi_block(con: duckdb.DuckDBPyConnection, scope: Scope | None = None) -> dict:
    """All KPIs for one slice. Returns {} when nothing was planned or run in that slice."""
    where, params = (scope or Scope()).where()
    cur = con.execute(PROD_SQL.format(where=where), params)
    p = dict(zip([d[0] for d in cur.description], cur.fetchone()))
    if not p["planned_min"] or not p["run_min"] or not p["started_qty"]:
        return {}
    cur = con.execute(STOP_SQL.format(where=where), params)
    s = dict(zip([d[0] for d in cur.description], cur.fetchone()))
    a, perf, q = p["availability"], p["performance"], p["quality"]
    out = {
        "oee": r4(a * perf * q),
        "availability": r4(a),
        "performance": r4(perf),
        "quality": r4(q),
        "scrap_rate": r4(p["scrap_rate"]),
        "rework_rate": r4(p["rework_rate"]),
        "plan_attainment": r4(p["plan_attainment"]),
        "planned_qty": int(p["planned_qty"]),
        "started_qty": int(p["started_qty"]),
        "final_good_qty": int(p["final_good_qty"]),
        "scrap_qty": int(p["scrap_qty"]),
        "planned_min": int(p["planned_min"]),
        "run_min": int(p["run_min"]),
        "downtime_min": int(s["downtime_min"]),
        "stops": int(s["stops"]),
        "breakdowns": int(s["breakdowns"]),
        "mttr_min": r4(s["mttr_min"]),
        "mtbf_min": r4(p["run_min"] / s["breakdowns"]) if s["breakdowns"] else None,
    }
    return out


def plant_extras(con: duckdb.DuckDBPyConnection) -> dict:
    """Plant-level KPIs that are not per cell: gauge first-time pass, on-time delivery, labour productivity."""
    gauge_ftp, otd, labour, alerts = con.execute("""
        WITH g AS (SELECT result FROM "QA_Start_Shift_Gauges" WHERE check_phase = 'START'
                   UNION ALL SELECT result FROM "QA_End_Shift_Gauges" WHERE check_phase = 'END'),
             sh AS (SELECT s.delivered_at <= r.due_at AND s.shipped_qty >= r.required_qty AS on_time
                    FROM "Log_Shipments" s LEFT JOIN "Plan_Customer_Releases" r USING (release_id))
        SELECT (SELECT avg(CASE WHEN result = 'PASS' THEN 1.0 ELSE 0.0 END) FROM g),
               (SELECT count(*) FILTER (WHERE on_time) FROM sh) / (SELECT count(*) FROM "Plan_Customer_Releases"),
               (SELECT sum(final_good_qty) FROM "Prod_Hourly_Output") / (SELECT sum(worked_hours) FROM "Prod_Shift_Staffing"),
               (SELECT count(*) FROM "Maint_Alerts")
    """).fetchone()
    return {"gauge_ftp": r4(gauge_ftp), "otd": r4(otd), "labour_productivity": r4(labour), "alerts": int(alerts)}
