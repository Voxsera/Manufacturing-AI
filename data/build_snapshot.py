"""
Signal - build the frontend data snapshot from the BIW workbook.

Usage:
    python data/build_snapshot.py path/to/BIW_One_Week_Data.xlsx web/src/data/snapshot.json

This is a stand-in for the backend during the frontend stage. Every number the
UI shows comes from this file, which is computed directly from the source data
using the plant's own counting rules (see BIW guide, "Data contract and counting
rules"). In the backend stage the same formulas move into the KPI engine.

KPI definitions (plant-level, per cell, per day, per shift):
  Availability   = run_min / planned_min                       (Prod_Hourly_Output)
  Performance    = sum(ideal_cycle_sec * started_qty) / 60 / run_min
  Quality (FPY)  = first_pass_good_qty / started_qty
  OEE            = Availability x Performance x Quality
  Scrap rate     = scrap_qty / started_qty
  Rework rate    = rework_good_qty / started_qty
  Plan attainment= final_good_qty / planned_qty
  Downtime       = sum(Prod_Stoppages.duration_min)  (cell stops, not alarms)
  MTTR           = mean(restored_at - reported_at)   (Maint_Breakdown_Repairs)
  MTBF           = run_min / breakdown count          (breakdowns linked to a stop)
  Gauge first-time pass = START + END PASS / (START + END), retests excluded
  On-time delivery = shipments delivered by release due_at / releases
  Labour productivity = final_good_qty / production worked hours
"""
import json
import sys
from datetime import datetime, timezone

import pandas as pd

SRC = sys.argv[1] if len(sys.argv) > 1 else "BIW_One_Week_Data.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "snapshot.json"

x = pd.read_excel(SRC, sheet_name=None, dtype={"shift": "Int64"})

h = x["Prod_Hourly_Output"].copy()
stops = x["Prod_Stoppages"].copy()
cal = x["Ref_Shift_Calendar"].copy()
cells = x["Ref_Cells"].copy()
assets = x["Ref_Assets"].copy()
repairs = x["Maint_Breakdown_Repairs"].copy()
g_start = x["QA_Start_Shift_Gauges"].copy()
g_end = x["QA_End_Shift_Gauges"].copy()
ship = x["Log_Shipments"].copy()
rel = x["Plan_Customer_Releases"].copy()
staff = x["Prod_Shift_Staffing"].copy()
alerts = x["Maint_Alerts"].copy()
shortages = x["Materials_Shortages"].copy()
holds = x["QA_Material_Holds"].copy()
sheet_map = x["01_Sheet_Map"].copy()
validation = x["06_Validation"].copy()
scen = x["07_Scenario_Notes"].copy()

for df in (h, stops, cal, staff):
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
h["shift"] = h["shift"].astype(int)


def r4(v):
    return None if v is None or pd.isna(v) else round(float(v), 4)


def prod_kpis(df: pd.DataFrame) -> dict:
    """Production KPIs from hourly output rows (already at hour grain, safe to sum)."""
    planned_min = df["planned_min"].sum()
    run_min = df["run_min"].sum()
    started = df["started_qty"].sum()
    fpg = df["first_pass_good_qty"].sum()
    if planned_min == 0 or run_min == 0 or started == 0:
        return {}
    a = run_min / planned_min
    p = (df["ideal_cycle_sec"] * df["started_qty"]).sum() / 60 / run_min
    q = fpg / started
    return {
        "oee": r4(a * p * q),
        "availability": r4(a),
        "performance": r4(p),
        "quality": r4(q),
        "scrap_rate": r4(df["scrap_qty"].sum() / started),
        "rework_rate": r4(df["rework_good_qty"].sum() / started),
        "plan_attainment": r4(df["final_good_qty"].sum() / df["planned_qty"].sum()),
        "planned_qty": int(df["planned_qty"].sum()),
        "started_qty": int(started),
        "final_good_qty": int(df["final_good_qty"].sum()),
        "scrap_qty": int(df["scrap_qty"].sum()),
        "planned_min": int(planned_min),
        "run_min": int(run_min),
    }


def stop_kpis(st: pd.DataFrame, run_min: int) -> dict:
    rp = repairs[repairs["stop_id"].isin(st["record_id"])]
    mttr = None
    if len(rp):
        mttr = (pd.to_datetime(rp["restored_at"]) - pd.to_datetime(rp["reported_at"])).dt.total_seconds().mean() / 60
    return {
        "downtime_min": int(st["duration_min"].sum()),
        "stops": int(len(st)),
        "breakdowns": int(len(rp)),
        "mttr_min": r4(mttr),
        "mtbf_min": r4(run_min / len(rp)) if len(rp) else None,
    }


def block(hrows: pd.DataFrame, srows: pd.DataFrame) -> dict:
    k = prod_kpis(hrows)
    if not k:
        return {}
    k.update(stop_kpis(srows, k["run_min"]))
    return k


stops["shift"] = stops["shift_key"].str.split("-").str[3].astype(int)

# Gauge first-time pass (retests excluded), On-time delivery, labour productivity: plant level
gauges = pd.concat([g_start[g_start["check_phase"] == "START"], g_end[g_end["check_phase"] == "END"]])
gauge_ftp = (gauges["result"] == "PASS").mean()

shipm = ship.merge(rel[["release_id", "due_at", "required_qty"]], on="release_id", how="left")
on_time = (pd.to_datetime(shipm["delivered_at"]) <= pd.to_datetime(shipm["due_at"])) & (
    shipm["shipped_qty"] >= shipm["required_qty"]
)
otd = on_time.sum() / len(rel)

prod_hours = staff["worked_hours"].sum()

plant = {}
for key, hs, ss in [
    ("all", h, stops),
    ("1", h[h["shift"] == 1], stops[stops["shift"] == 1]),
    ("2", h[h["shift"] == 2], stops[stops["shift"] == 2]),
]:
    plant[key] = block(hs, ss)
plant["all"]["gauge_ftp"] = r4(gauge_ftp)
plant["all"]["otd"] = r4(otd)
plant["all"]["labour_productivity"] = r4(h["final_good_qty"].sum() / prod_hours)
plant["all"]["alerts"] = int(len(alerts))

dates = sorted(h["date"].unique())
daily = []
for d in dates:
    row = {"date": d}
    for key, hs, ss in [
        ("all", h[h["date"] == d], stops[stops["date"] == d]),
        ("1", h[(h["date"] == d) & (h["shift"] == 1)], stops[(stops["date"] == d) & (stops["shift"] == 1)]),
        ("2", h[(h["date"] == d) & (h["shift"] == 2)], stops[(stops["date"] == d) & (stops["shift"] == 2)]),
    ]:
        b = block(hs, ss)
        if b:
            row[key] = b
    daily.append(row)

# Cells
cell_list = []
for _, c in cells.iterrows():
    cid = c["cell_id"]
    hc, sc = h[h["cell_id"] == cid], stops[stops["cell_id"] == cid]
    robots = assets[(assets["cell_id"] == cid) & (assets["asset_class"] == "ROBOT")]
    heat = []
    for d in dates:
        b = block(hc[hc["date"] == d], sc[sc["date"] == d])
        heat.append({"date": d, "oee": b.get("oee") if b else None, "downtime_min": b.get("downtime_min") if b else None})
    shifts = []
    for sk, g in hc.groupby("shift_key"):
        g = g.sort_values("hour_start")
        shifts.append({
            "shift_key": sk,
            "date": g["date"].iloc[0],
            "shift": int(g["shift"].iloc[0]),
            "product_id": g["product_id"].iloc[0],
            "hours": [
                {
                    "hour": pd.to_datetime(r.hour_start).strftime("%H:%M"),
                    "planned": int(r.planned_qty),
                    "good": int(r.final_good_qty),
                    "scrap": int(r.scrap_qty),
                    "stop_min": int(r.stop_min),
                }
                for r in g.itertuples()
            ],
        })
    cell_list.append({
        "id": cid,
        "name": c["cell_name"],
        "robots": int(len(robots)),
        "spot": int(c["spot_robots"]), "mig": int(c["mig_robots"]),
        "laser": int(c["laser_robots"]), "handling": int(c["handling_robots"]),
        "operators": int(c["standard_operators"]),
        "base_cycle_sec": int(c["base_cycle_sec"]),
        "kpis": block(hc, sc),
        "heat": heat,
        "shifts": shifts,
    })

# Pareto of downtime by reason
pareto = (
    stops.groupby("reason")["duration_min"].agg(["sum", "count"]).sort_values("sum", ascending=False).reset_index()
)
pareto_list = [{"reason": r.reason, "minutes": int(r["sum"]), "stops": int(r["count"])} for _, r in pareto.iterrows()]

# Events: every cell stop, plus the gauge failure and line-side shortage, newest first
events = []
for r in stops.itertuples():
    events.append({
        "id": r.record_id,
        "at": pd.to_datetime(r.start_at).strftime("%Y-%m-%d %H:%M"),
        "cell": r.cell_id,
        "asset": r.asset_id,
        "type": "stop",
        "reason": r.reason,
        "minutes": int(r.duration_min),
        "scenario": None if pd.isna(r.scenario_id) else r.scenario_id,
    })
for r in gauges[gauges["result"] == "FAIL"].itertuples():
    events.append({
        "id": r.record_id, "at": pd.to_datetime(r.checked_at).strftime("%Y-%m-%d %H:%M"),
        "cell": r.cell_id, "asset": r.gauge_id, "type": "gauge_fail",
        "reason": f"{r.characteristic} {r.actual_mm} mm (limit {r.upper_limit_mm} mm)", "minutes": None, "scenario": None,
    })
for r in shortages.itertuples():
    events.append({
        "id": r.record_id, "at": pd.to_datetime(r.start_at).strftime("%Y-%m-%d %H:%M"),
        "cell": r.cell_id, "asset": r.material_id, "type": "shortage",
        "reason": f"Line-side shortage, {int(r.short_qty)} pcs", "minutes": None, "scenario": None,
    })
events.sort(key=lambda e: e["at"], reverse=True)

tables = [
    {
        "name": r.Sheet_Name, "department": r.Department, "row_meaning": r.One_Row_Represents,
        "purpose": r.Purpose_Relevance, "stage": r.Process_Stage, "rows": int(r.Record_Count),
    }
    for r in sheet_map.itertuples()
]
checks = [{"check": r.Check, "status": r.Status, "failures": int(r.Failure_Count), "detail": r.Detail}
          for r in validation.itertuples()]
scenarios = [
    {"id": r.Scenario_ID, "date": str(r.Date)[:10], "cell": r.Cell, "shift": int(r.Shift), "reason": r.Reason,
     "minutes": int(r.Stop_Minutes), "asset": r.Asset, "cause": r.Cause, "action": r.Action, "stop_id": r.Stop_Record}
    for r in scen.itertuples()
]

# Evidence for the four documented trace scenarios (used by the Ask preview until the AI engine is live)
errors = x["Maint_Errors"]
parts = x["Crib_Parts_Issues"]
labour = x["Maint_Labor"]
cond = x["Maint_Condition_Readings"]
mat_inv = x["Materials_Inventory"]
fg_inv = x["Warehouse_FG_Inventory"]
tool_rep = x["Tool_Repairs"]
tool_adj = x["Tool_Fixture_Adjustments"]


def recs(df, cols):
    out = []
    for r in df[cols].to_dict("records"):
        out.append({k: (None if pd.isna(v) else (v.strftime("%Y-%m-%d %H:%M") if hasattr(v, "strftime") else v))
                    for k, v in r.items()})
    return out


evidence = {}
for s in scenarios:
    st = stops[stops["record_id"] == s["stop_id"]]
    ev = {"stop": recs(st, ["record_id", "cell_id", "asset_id", "start_at", "end_at", "duration_min", "reason"])}
    er = errors[errors["stop_id"] == s["stop_id"]]
    if len(er):
        ev["fault"] = recs(er, ["record_id", "fault_code", "description", "occurred_at", "reset_at"])
    rp = repairs[repairs["stop_id"] == s["stop_id"]]
    if len(rp):
        ev["repair"] = recs(rp, ["record_id", "wo_id", "technician_id", "reported_at", "response_at", "restored_at",
                                 "confirmed_cause", "corrective_action"])
        wo = rp["wo_id"].iloc[0]
        ev["parts"] = recs(parts[parts["wo_id"] == wo], ["record_id", "spare_part_id", "qty", "issue_cost_usd"])
        ev["labour"] = recs(labour[labour["wo_id"] == wo], ["record_id", "employee_id", "hours", "labor_cost_usd"])
        day = pd.to_datetime(st["start_at"].iloc[0])
        cr = cond[(cond["asset_id"] == s["asset"]) & (pd.to_datetime(cond["sample_at"]).dt.date == day.date())
                  & (pd.to_datetime(cond["sample_at"]) <= day)]
        if len(cr):
            ev["readings_before_stop"] = recs(cr, ["record_id", "sample_at", "motor_temp_c", "motor_load_pct",
                                                   "coolant_flow_lpm", "air_pressure_bar"])
    sh = shortages[shortages["stop_id"] == s["stop_id"]]
    if len(sh):
        ev["shortage"] = recs(sh, ["record_id", "material_id", "short_qty", "location", "cause", "start_at", "end_at"])
        mid = sh["material_id"].iloc[0]
        mi = mat_inv[(mat_inv["material_id"] == mid) & (pd.to_datetime(mat_inv["date"]).dt.strftime("%Y-%m-%d") == s["date"])]
        ev["warehouse_stock"] = recs(mi, ["record_id", "material_id", "opening_qty", "receipts_qty", "issues_qty", "closing_qty"])
    if s["reason"] == "QUALITY_HOLD":
        gs = g_start[(g_start["shift_key"] == st["shift_key"].iloc[0]) &
                     ((g_start["result"] == "FAIL") | (g_start["check_phase"] == "RETEST"))]
        ev["gauge"] = recs(gs, ["record_id", "checked_at", "characteristic", "upper_limit_mm", "actual_mm", "result", "check_phase"])
        ev["hold"] = recs(holds[holds["cell_id"] == s["cell"]], ["record_id", "hold_at", "released_at", "held_qty", "reason"])
        ev["tool_repair"] = recs(tool_rep[tool_rep["stop_id"] == s["stop_id"]], ["record_id", "fixture_id", "symptom", "action", "start_at", "end_at"])
        ev["adjustment"] = recs(tool_adj[tool_adj["cell_id"] == s["cell"]], ["record_id", "feature", "before_offset_mm", "after_offset_mm", "adjusted_at"])
    fg = fg_inv[(fg_inv["product_id"].str.startswith(s["cell"])) &
                (pd.to_datetime(fg_inv["date"]).dt.strftime("%Y-%m-%d") == s["date"])]
    ev["fg_inventory"] = recs(fg, ["record_id", "product_id", "opening_qty", "produced_good_qty", "shipped_qty", "closing_qty"])
    hs = h[h["shift_key"] == st["shift_key"].iloc[0]]
    ev["shift_output"] = {"planned_qty": int(hs["planned_qty"].sum()), "final_good_qty": int(hs["final_good_qty"].sum()),
                          "stop_min": int(hs["stop_min"].sum())}
    evidence[s["id"]] = ev

# Early warning (statistical, preview of the prediction layer):
# flag robot readings more than 2.5 standard deviations from the fleet baseline on
# coolant flow or motor temperature, then link each flagged asset to its next cell stop.
Z = 2.5
cw = cond.copy()
cw["sample_at"] = pd.to_datetime(cw["sample_at"])
baseline = {}
for col in ["motor_temp_c", "coolant_flow_lpm"]:
    mu, sd = cw[col].mean(), cw[col].std()
    baseline[col] = {"mean": r4(mu), "std": r4(sd), "readings": int(cw[col].notna().sum())}
    cw["z_" + col] = (cw[col] - mu) / sd
flag = cw[(cw["z_motor_temp_c"].abs() > Z) | (cw["z_coolant_flow_lpm"].abs() > Z)].sort_values("sample_at")
warnings = []
for aid, g in flag.groupby("asset_id"):
    first = g["sample_at"].min()
    st_a = stops[(stops["asset_id"] == aid) & (pd.to_datetime(stops["start_at"]) >= first)].sort_values("start_at")
    nxt = st_a.iloc[0] if len(st_a) else None
    warnings.append({
        "asset": aid,
        "cell": g["cell_id"].iloc[0],
        "first_flag_at": first.strftime("%Y-%m-%d %H:%M"),
        "readings": [
            {"record_id": r.record_id, "at": r.sample_at.strftime("%Y-%m-%d %H:%M"),
             "motor_temp_c": float(r.motor_temp_c), "coolant_flow_lpm": None if pd.isna(r.coolant_flow_lpm) else float(r.coolant_flow_lpm),
             "z_temp": r4(r.z_motor_temp_c), "z_flow": r4(r.z_coolant_flow_lpm)}
            for r in g.itertuples()
        ],
        "next_stop": None if nxt is None else {
            "record_id": nxt["record_id"], "start_at": pd.to_datetime(nxt["start_at"]).strftime("%Y-%m-%d %H:%M"),
            "minutes": int(nxt["duration_min"]), "reason": nxt["reason"],
            "lead_time_min": int((pd.to_datetime(nxt["start_at"]) - first).total_seconds() // 60),
        },
    })
# Hourly trend for every flagged asset on the day it was flagged (for the chart)
for w in warnings:
    day = pd.to_datetime(w["first_flag_at"]).date()
    tr = cw[(cw["asset_id"] == w["asset"]) & (cw["sample_at"].dt.date == day)].sort_values("sample_at")
    w["trend"] = [{"at": r.sample_at.strftime("%H:%M"), "motor_temp_c": float(r.motor_temp_c),
                   "coolant_flow_lpm": None if pd.isna(r.coolant_flow_lpm) else float(r.coolant_flow_lpm)}
                  for r in tr.itertuples()]
early_warning = {"method": f"|z| > {Z} vs fleet baseline", "z": Z, "baseline": baseline,
                 "total_readings": int(len(cw)), "flagged_readings": int(len(flag)), "assets": warnings}

snapshot = {
    "meta": {
        "plant": "BIW Works",
        "dataset": "Synthetic BIW Works v1.0 (sample data)",
        "week_start": "2026-08-31",
        "week_end": "2026-09-06",
        "timezone": "America/Chicago",
        "production_dates": dates,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tables": len(tables),
        "records": int(sum(t["rows"] for t in tables)),
        "robots": int((assets["asset_class"] == "ROBOT").sum()),
        "cells": int(len(cells)),
    },
    "plant": plant,
    "daily": daily,
    "cells": cell_list,
    "pareto": pareto_list,
    "events": events,
    "tables": tables,
    "checks": checks,
    "scenarios": scenarios,
    "evidence": evidence,
    "early_warning": early_warning,
}

with open(OUT, "w") as f:
    json.dump(snapshot, f, indent=1, default=str)
print(f"Wrote {OUT}: {len(tables)} tables, {snapshot['meta']['records']} records, OEE {plant['all']['oee']:.3f}")
