"""Early warnings: robot readings far from the fleet's normal range.

Method: for coolant_flow_lpm and motor_temp_c, compare every reading with the mean
and standard deviation of all robots (the fleet baseline). A reading is flagged when
it is more than Z standard deviations away (|z| > Z). Each flagged robot is then
linked to its next cell stop to show the lead time the warning would have given.

Statistics only, calculated in SQL. No machine-learning model.
"""
from __future__ import annotations

import duckdb

from .kpis import r4

Z = 2.5
SIGNALS = ["motor_temp_c", "coolant_flow_lpm"]


def _ts(v) -> str:
    return v.strftime("%Y-%m-%d %H:%M")


def early_warning(con: duckdb.DuckDBPyConnection, z: float = Z) -> dict:
    con_ = con.cursor()
    stats = con_.execute("""
        SELECT avg(motor_temp_c), stddev_samp(motor_temp_c), count(motor_temp_c),
               avg(coolant_flow_lpm), stddev_samp(coolant_flow_lpm), count(coolant_flow_lpm), count(*)
        FROM "Maint_Condition_Readings" """).fetchone()
    baseline = {
        "motor_temp_c": {"mean": r4(stats[0]), "std": r4(stats[1]), "readings": int(stats[2])},
        "coolant_flow_lpm": {"mean": r4(stats[3]), "std": r4(stats[4]), "readings": int(stats[5])},
    }

    scored = """
        WITH b AS (SELECT avg(motor_temp_c) mt, stddev_samp(motor_temp_c) st,
                          avg(coolant_flow_lpm) mf, stddev_samp(coolant_flow_lpm) sf FROM "Maint_Condition_Readings")
        SELECT r.record_id, r.sample_at, r.asset_id, r.cell_id, r.motor_temp_c, r.coolant_flow_lpm,
               (r.motor_temp_c - b.mt) / b.st AS z_temp, (r.coolant_flow_lpm - b.mf) / b.sf AS z_flow
        FROM "Maint_Condition_Readings" r, b"""
    flagged = con_.execute(f"""
        SELECT * FROM ({scored}) WHERE abs(z_temp) > ? OR coalesce(abs(z_flow), 0) > ?
        ORDER BY asset_id, sample_at, record_id""", [z, z]).fetchall()

    assets: dict[str, list] = {}
    for row in flagged:
        assets.setdefault(row[2], []).append(row)

    warnings = []
    for asset, rows in assets.items():
        first = rows[0][1]
        nxt = con_.execute("""
            SELECT record_id, start_at, duration_min, reason FROM "Prod_Stoppages"
            WHERE asset_id = ? AND start_at >= ? ORDER BY start_at LIMIT 1""", [asset, first]).fetchone()
        trend = con_.execute("""
            SELECT sample_at, motor_temp_c, coolant_flow_lpm FROM "Maint_Condition_Readings"
            WHERE asset_id = ? AND CAST(sample_at AS DATE) = CAST(? AS DATE) ORDER BY sample_at""", [asset, first]).fetchall()
        warnings.append({
            "asset": asset,
            "cell": rows[0][3],
            "first_flag_at": _ts(first),
            "readings": [
                {"record_id": r[0], "at": _ts(r[1]), "motor_temp_c": float(r[4]),
                 "coolant_flow_lpm": None if r[5] is None else float(r[5]),
                 "z_temp": r4(r[6]), "z_flow": r4(r[7])}
                for r in rows
            ],
            "next_stop": None if nxt is None else {
                "record_id": nxt[0], "start_at": _ts(nxt[1]), "minutes": int(nxt[2]), "reason": nxt[3],
                "lead_time_min": int((nxt[1] - first).total_seconds() // 60),
            },
            "trend": [{"at": t[0].strftime("%H:%M"), "motor_temp_c": float(t[1]),
                       "coolant_flow_lpm": None if t[2] is None else float(t[2])} for t in trend],
        })

    return {
        "method": f"|z| > {z} vs fleet baseline",
        "z": z,
        "baseline": baseline,
        "total_readings": int(stats[6]),
        "flagged_readings": len(flagged),
        "assets": warnings,
    }
