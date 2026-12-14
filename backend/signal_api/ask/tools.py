"""Fact queries for Ask Signal. SQL calculates; nothing here is written by the AI.

Each tool returns Facts:
  lines      - the only information the AI is allowed to use, already formatted
  key_facts  - the headline figures shown as chips in the answer
  sources    - table names and record IDs behind the answer
  plain      - a complete written answer from templates, used when the AI is off,
               unavailable, or fails the fact check

The plant's scenario labels (07_Scenario_Notes, Prod_Stoppages.scenario_id) are never
used: the dataset guide says to keep them out of AI testing.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import duckdb

from ..early_warning import early_warning
from ..kpis import KPI_DEFS, Scope, kpi_block, plant_extras
from .fmt import date_label, hhmm, num, pct, reason_label

Con = duckdb.DuckDBPyConnection
OEE_TARGET = next(d["target"] for d in KPI_DEFS if d["key"] == "oee")


@dataclass
class Facts:
    tool: str
    scope: str = ""
    answerable: bool = True
    lines: list[str] = field(default_factory=list)
    key_facts: list[dict] = field(default_factory=list)
    sources: list[dict] = field(default_factory=list)
    plain: list[str] = field(default_factory=list)

    def fact(self, label: str, value: str):
        self.key_facts.append({"label": label, "value": value})

    def source(self, table: str, records: list[str] | None = None, note: str | None = None):
        s = {"table": table, "records": list(records or [])}
        if note:
            s["note"] = note
        self.sources.append(s)


def _rows(con: Con, sql: str, params: list | None = None) -> list[dict]:
    cur = con.execute(sql, params or [])
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def scope_label(scope: Scope) -> str:
    label = scope.cell or "the plant"
    label += f" on {date_label(scope.date)}" if scope.date else " this week"
    if scope.shift:
        label += f", shift {scope.shift}"
    return label


def _stop_filter(scope: Scope, reason: str | None = None, asset: str | None = None) -> tuple[str, list]:
    where, params = scope.where()
    if reason:
        where += " AND reason = ?"
        params.append(reason)
    if asset:
        where += " AND asset_id = ?"
        params.append(asset)
    return where, params


def _hourly_note(con: Con, scope: Scope) -> str:
    where, params = scope.where()
    n = con.execute(f"SELECT count(*) FROM calc.hourly WHERE {where}", params).fetchone()[0]
    return f"{n} hourly production rows for {scope_label(scope)}"


def _stop_ids(con: Con, scope: Scope) -> list[str]:
    where, params = scope.where()
    return [r[0] for r in con.execute(f"SELECT record_id FROM calc.stops WHERE {where} ORDER BY start_at", params).fetchall()]


# ------------------------------------------------------------------ stops


def stop_event(con: Con, scope: Scope, reason: str | None = None, asset: str | None = None) -> Facts:
    """A specific stop: what happened, why, how it was fixed, what it cost."""
    where, params = _stop_filter(scope, reason, asset)
    stops = _rows(con, f"SELECT * FROM calc.stops WHERE {where} ORDER BY start_at", params)
    label = scope_label(scope)
    if not stops:
        f = Facts("stop_event", label)
        what = f"{reason_label(reason)} stops" if reason else "cell stops"
        f.lines.append(f"No {what} are recorded for {label}{f' on {asset}' if asset else ''}.")
        f.plain.append(f"**No {what} are recorded for {label}{f' on {asset}' if asset else ''}.**")
        f.source("Prod_Stoppages", [], f"Searched all stops for {label}")
        return f
    if len(stops) > 1:
        return _stop_list(con, scope, stops)
    return _stop_detail(con, stops[0])


def _stop_list(con: Con, scope: Scope, stops: list[dict]) -> Facts:
    label = scope_label(scope)
    f = Facts("stop_list", label)
    total = sum(s["duration_min"] for s in stops)
    f.lines.append(f"{len(stops)} cell stops are recorded for {label}, {total} minutes in total.")
    for s in stops:
        f.lines.append(f"{s['cell_id']} stopped on {date_label(s['start_at'])} (shift {s['shift']}) from {hhmm(s['start_at'])} to "
                       f"{hhmm(s['end_at'])}: {s['duration_min']} min, {reason_label(s['reason'])} on {s['asset_id']}.")
    longest = max(stops, key=lambda s: s["duration_min"])
    f.plain.append(f"**{len(stops)} cell stops are recorded for {label}, {total} minutes in total.** The longest was the "
                   f"{reason_label(longest['reason'])} on {longest['asset_id']} at {hhmm(longest['start_at'])} on "
                   f"{date_label(longest['start_at'])} ({longest['duration_min']} min).")
    f.plain.append("; ".join(f"{s['cell_id']} {date_label(s['start_at'])} {hhmm(s['start_at'])}, {s['duration_min']} min, "
                             f"{reason_label(s['reason'])}" for s in stops) + ".")
    f.plain.append("Ask about one of them (for example by giving the shift) for the full cause and repair.")
    f.fact("Stops", str(len(stops)))
    f.fact("Lost", f"{total} min")
    f.source("Prod_Stoppages", [s["record_id"] for s in stops])
    return f


def _stop_detail(con: Con, s: dict) -> Facts:
    sid, cell, asset = s["record_id"], s["cell_id"], s["asset_id"]
    day, shift = date_label(s["start_at"]), s["shift"]
    f = Facts("stop_event", f"{cell} on {day}, shift {shift}")
    reason = reason_label(s["reason"])
    f.lines += [
        f"Cell {cell} stopped on {day}, shift {shift}, from {hhmm(s['start_at'])} to {hhmm(s['end_at'])}.",
        f"Cell time lost: {s['duration_min']} min. Recorded stop reason: {reason}. Equipment: {asset}.",
    ]
    f.fact("Cell loss", f"{s['duration_min']} min")
    f.fact("Stopped", f"{hhmm(s['start_at'])}–{hhmm(s['end_at'])}")
    f.source("Prod_Stoppages", [sid])
    plain = [f"**{cell} lost {s['duration_min']} minutes on {day}, shift {shift}.** {asset} stopped at "
             f"{hhmm(s['start_at'])} with a {reason}"]

    fault = _rows(con, 'SELECT * FROM "Maint_Errors" WHERE stop_id = ? ORDER BY record_id', [sid])
    if fault:
        e = fault[0]
        f.lines.append(f"Machine fault {e['fault_code']} at {hhmm(e['occurred_at'])}: {e['description']}.")
        plain[0] += f" (fault {e['fault_code']}: {str(e['description']).lower()})"
        f.source("Maint_Errors", [r["record_id"] for r in fault])
    plain[0] += "."

    repair = _rows(con, """SELECT *, (epoch(restored_at) - epoch(reported_at)) / 60.0 AS restore_min
                           FROM "Maint_Breakdown_Repairs" WHERE stop_id = ? ORDER BY record_id""", [sid])
    if repair:
        r = repair[0]
        f.lines += [
            f"Work order {r['wo_id']} was reported at {hhmm(r['reported_at'])}; technician {r['technician_id']} responded at "
            f"{hhmm(r['response_at'])}; the equipment was restored at {hhmm(r['restored_at'])} "
            f"({num(r['restore_min'])} min from report to restore).",
            f"Confirmed cause: {r['confirmed_cause']}. Corrective action: {r['corrective_action']}.",
        ]
        text = (f"The confirmed cause was {str(r['confirmed_cause']).lower()}. Work order {r['wo_id']} was reported at "
                f"{hhmm(r['reported_at'])}, {r['technician_id']} responded at {hhmm(r['response_at'])}, and after "
                f"{str(r['corrective_action']).lower()} the equipment was restored at {hhmm(r['restored_at'])}.")
        f.fact("Cause", str(r["confirmed_cause"]))
        f.source("Maint_Breakdown_Repairs", [x["record_id"] for x in repair])
        parts = _rows(con, 'SELECT * FROM "Crib_Parts_Issues" WHERE wo_id = ? ORDER BY record_id', [r["wo_id"]])
        labour = _rows(con, 'SELECT * FROM "Maint_Labor" WHERE wo_id = ? ORDER BY record_id', [r["wo_id"]])
        for p in parts:
            f.lines.append(f"Spare part {p['spare_part_id']} issued: {p['qty']} pcs, cost ${num(p['issue_cost_usd'])}.")
        for lb in labour:
            f.lines.append(f"Maintenance labour booked: {num(lb['hours'], 1)} h, cost ${num(lb['labor_cost_usd'], 2)}.")
        if parts:
            text += f" Spare part {parts[0]['spare_part_id']} was issued (${num(parts[0]['issue_cost_usd'])})"
            text += (f" and {num(labour[0]['hours'], 1)} labour hours were booked (${num(labour[0]['labor_cost_usd'], 2)})."
                     if labour else ".")
            f.source("Crib_Parts_Issues", [p["record_id"] for p in parts])
        if labour:
            f.source("Maint_Labor", [x["record_id"] for x in labour])
        plain.append(text)

        # Only say the readings warned of it when the early-warning check actually flagged this stop.
        ew = early_warning(con)
        warned = next((a for a in ew["assets"] if a["asset"] == asset and a["next_stop"]
                       and a["next_stop"]["record_id"] == sid), None)
        if warned:
            rd = _rows(con, """SELECT record_id, sample_at, motor_temp_c, coolant_flow_lpm FROM "Maint_Condition_Readings"
                               WHERE asset_id = ? AND sample_at >= strptime(?, '%Y-%m-%d %H:%M') AND sample_at <= ?
                               ORDER BY sample_at""", [asset, warned["first_flag_at"], s["start_at"]])
            first, last = rd[0], rd[-1]
            lead = warned["next_stop"]["lead_time_min"]
            f.lines += [
                f"Early warning: {asset}'s readings first left the fleet's normal range at {hhmm(first['sample_at'])}, "
                f"{lead} min before the stop.",
                f"Coolant flow went from {first['coolant_flow_lpm']} L/min at {hhmm(first['sample_at'])} to "
                f"{last['coolant_flow_lpm']} L/min at {hhmm(last['sample_at'])}; motor temperature went from "
                f"{first['motor_temp_c']} °C to {last['motor_temp_c']} °C.",
            ]
            plain.append(f"The readings showed it coming: {asset} was flagged at {hhmm(first['sample_at'])}, {lead} minutes "
                         f"before the stop. Coolant flow fell from {first['coolant_flow_lpm']} to {last['coolant_flow_lpm']} "
                         f"L/min while motor temperature rose from {first['motor_temp_c']} to {last['motor_temp_c']} °C.")
            f.fact("Warning lead time", f"{lead} min")
            f.source("Maint_Condition_Readings", [x["record_id"] for x in rd], "Readings from the first flag to the stop")

    shortage = _rows(con, 'SELECT * FROM "Materials_Shortages" WHERE stop_id = ? ORDER BY record_id', [sid])
    if shortage:
        sh = shortage[0]
        stock = _rows(con, """SELECT * FROM "Materials_Inventory" WHERE material_id = ?
                              AND CAST(date AS DATE) = CAST(? AS DATE) ORDER BY record_id""", [sh["material_id"], s["start_at"]])
        f.lines.append(f"Line-side shortage of {sh['material_id']}: {sh['short_qty']} pcs short at {sh['location']} from "
                       f"{hhmm(sh['start_at'])} to {hhmm(sh['end_at'])}. Recorded cause: {sh['cause']}.")
        text = (f"Component {sh['material_id']} was {sh['short_qty']} pieces short at the line from {hhmm(sh['start_at'])} "
                f"to {hhmm(sh['end_at'])}. Recorded cause: {str(sh['cause']).lower()}.")
        if stock:
            st = stock[0]
            f.lines.append(f"Warehouse stock of {sh['material_id']} that day: opening {num(st['opening_qty'])} pcs, "
                           f"closing {num(st['closing_qty'])} pcs (day-end snapshot).")
            text += (f" The warehouse held {num(st['opening_qty'])} pieces that morning and closed the day at "
                     f"{num(st['closing_qty'])}, so this was a replenishment miss, not a stock-out.")
            f.fact("Warehouse stock", f"{num(st['opening_qty'])} pcs")
            f.source("Materials_Inventory", [x["record_id"] for x in stock], "Day-end snapshot, not summed across days")
        plain.append(text)
        f.source("Materials_Shortages", [x["record_id"] for x in shortage])

    if s["reason"] == "QUALITY_HOLD":
        gauges = _rows(con, """SELECT * FROM "QA_Start_Shift_Gauges" WHERE shift_key = ?
                               AND (result = 'FAIL' OR check_phase = 'RETEST') ORDER BY checked_at""", [s["shift_key"]])
        fail = next((g for g in gauges if g["result"] == "FAIL"), None)
        retest = next((g for g in gauges if g["check_phase"] == "RETEST"), None)
        hold = _rows(con, """SELECT * FROM "QA_Material_Holds" WHERE cell_id = ?
                             AND CAST(hold_at AS DATE) = CAST(? AS DATE) ORDER BY record_id""", [cell, s["start_at"]])
        adj = _rows(con, """SELECT * FROM "Tool_Fixture_Adjustments" WHERE cell_id = ?
                            AND CAST(adjusted_at AS DATE) = CAST(? AS DATE) ORDER BY record_id""", [cell, s["start_at"]])
        tool = _rows(con, 'SELECT * FROM "Tool_Repairs" WHERE stop_id = ? ORDER BY record_id', [sid])
        text = ""
        if fail:
            f.lines.append(f"Start-of-shift gauge check at {hhmm(fail['checked_at'])} failed: {fail['characteristic']} "
                           f"measured {fail['actual_mm']} mm against an upper limit of {fail['upper_limit_mm']} mm.")
            text += (f"The start-of-shift gauge check failed: {fail['characteristic']} measured {fail['actual_mm']} mm "
                     f"against an upper limit of {fail['upper_limit_mm']} mm.")
        if hold:
            f.lines.append(f"Parts placed on hold: {hold[0]['held_qty']} pcs ({hold[0]['reason']}).")
            text += f" {hold[0]['held_qty']} parts were put on hold."
            f.source("QA_Material_Holds", [x["record_id"] for x in hold])
        if tool:
            f.lines.append(f"Tooling repair on {tool[0]['fixture_id']}: symptom {tool[0]['symptom']}; action {tool[0]['action']}.")
            f.source("Tool_Repairs", [x["record_id"] for x in tool])
        if adj:
            f.lines.append(f"Fixture adjustment ({adj[0]['feature']}): offset changed from {adj[0]['before_offset_mm']} mm "
                           f"to {adj[0]['after_offset_mm']} mm at {hhmm(adj[0]['adjusted_at'])}.")
            text += (f" Tooling adjusted the fixture's {adj[0]['feature']} locator from a {adj[0]['before_offset_mm']} mm offset "
                     f"to {adj[0]['after_offset_mm']} mm.")
            f.source("Tool_Fixture_Adjustments", [x["record_id"] for x in adj])
        if retest:
            f.lines.append(f"Retest at {hhmm(retest['checked_at'])}: {retest['actual_mm']} mm, result {retest['result']}. "
                           "The original failed result stays on record next to the retest.")
            text += (f" The retest at {hhmm(retest['checked_at'])} measured {retest['actual_mm']} mm and "
                     f"{'passed' if retest['result'] == 'PASS' else 'failed'}.")
        if fail and retest:
            f.fact("Gauge reading", f"{fail['actual_mm']} → {retest['actual_mm']} mm")
        if gauges:
            f.source("QA_Start_Shift_Gauges", [g["record_id"] for g in gauges])
        if text:
            plain.append(text.strip())

    out = con.execute("""SELECT sum(planned_qty), sum(final_good_qty), sum(stop_min) FROM calc.hourly
                         WHERE shift_key = ? AND cell_id = ?""", [s["shift_key"], cell]).fetchone()
    if out[0] is not None:
        f.lines.append(f"{cell} output that shift: {num(out[1])} final-good units against {num(out[0])} planned; "
                       f"{num(out[2])} stop minutes in the hourly ledger.")
        f.fact("Shift output", f"{num(out[1])} of {num(out[0])} planned")
        f.source("Prod_Hourly_Output", [], f"Hourly rows for shift {s['shift_key']}")
    fg = _rows(con, """SELECT * FROM "Warehouse_FG_Inventory" WHERE starts_with(product_id, ?)
                       AND CAST(date AS DATE) = CAST(? AS DATE) ORDER BY record_id""", [cell, s["start_at"]])
    if fg:
        stock = ", ".join(f"{r['product_id']} {num(r['closing_qty'])}" for r in fg)
        f.lines.append(f"Finished-goods stock at day end for {cell}'s products: {stock} units.")
        if out[0] is not None:
            plain.append(f"The shift made {num(out[1])} of {num(out[0])} planned units; finished-goods stock at day end "
                         f"was {stock} units.")
        f.source("Warehouse_FG_Inventory", [r["record_id"] for r in fg], "Day-end snapshot")
    f.plain = plain
    return f


# ------------------------------------------------------------------ KPIs


def _no_production(tool: str, scope: Scope) -> Facts:
    label = scope_label(scope)
    f = Facts(tool, label)
    f.lines.append(f"No production was planned for {label}, so there are no production KPIs to report.")
    f.plain.append(f"**No production was planned for {label}**, so there is nothing to measure there.")
    f.source("Ref_Shift_Calendar", [], "No scheduled shifts in this slice")
    return f


def kpi_summary(con: Con, scope: Scope) -> Facts:
    k = kpi_block(con, scope)
    if not k:
        return _no_production("kpi_summary", scope)
    label = scope_label(scope)
    f = Facts("kpi_summary", label)
    factors = sorted([("availability", k["availability"], "stops took run time away"),
                      ("performance", k["performance"], "the cells ran slower than their ideal cycle times"),
                      ("quality", k["quality"], "first-pass rejects reduced good output")], key=lambda x: x[1])
    gap = factors[0]
    f.lines += [
        f"OEE for {label}: {pct(k['oee'])}. Target: {pct(OEE_TARGET, 0)}.",
        f"Availability {pct(k['availability'])}, performance {pct(k['performance'])}, quality (first-pass yield) {pct(k['quality'])}.",
        f"Lowest of the three factors: {gap[0]} ({pct(gap[1])}), meaning {gap[2]}.",
        f"Downtime: {num(k['downtime_min'])} min across {k['stops']} cell stops.",
    ]
    if not (scope.cell or scope.date or scope.shift):
        x = plant_extras(con)
        f.lines.append(f"Gauge first-time pass rate: {pct(x['gauge_ftp'])}. On-time delivery: {pct(x['otd'])}.")
    met = "above" if k["oee"] >= OEE_TARGET else "below"
    f.plain = [
        f"**OEE for {label} was {pct(k['oee'])}**, {met} the {pct(OEE_TARGET, 0)} target.",
        f"That is availability {pct(k['availability'])} × performance {pct(k['performance'])} × quality {pct(k['quality'])}. "
        f"The lowest factor is {gap[0]} ({pct(gap[1])}): {gap[2]}. Downtime was {num(k['downtime_min'])} minutes across "
        f"{k['stops']} cell stops.",
    ]
    for label_, key in (("OEE", "oee"), ("Availability", "availability"), ("Performance", "performance"), ("Quality (FPY)", "quality")):
        f.fact(label_, pct(k[key]))
    f.source("Prod_Hourly_Output", [], _hourly_note(con, scope))
    f.source("Prod_Stoppages", _stop_ids(con, scope))
    return f


def downtime_causes(con: Con, scope: Scope) -> Facts:
    where, params = scope.where()
    label = scope_label(scope)
    p = _rows(con, f"""SELECT reason, sum(duration_min) AS minutes, count(*) AS stops FROM calc.stops WHERE {where}
                       GROUP BY reason ORDER BY minutes DESC, reason""", params)
    f = Facts("downtime_causes", label)
    if not p:
        f.lines.append(f"No cell stops are recorded for {label}.")
        f.plain.append(f"**No cell stops are recorded for {label}.**")
        f.source("Prod_Stoppages", [], f"Searched all stops for {label}")
        return f
    total = sum(r["minutes"] for r in p)
    n = sum(r["stops"] for r in p)
    top = p[:3]
    share = sum(r["minutes"] for r in top) / total
    longest = _rows(con, f"SELECT * FROM calc.stops WHERE {where} ORDER BY duration_min DESC, start_at LIMIT 1", params)[0]
    f.lines.append(f"Downtime for {label}: {total} min across {n} cell stops.")
    for i, r in enumerate(p, 1):
        f.lines.append(f"Cause #{i}: {reason_label(r['reason'])}, {r['minutes']} min from {r['stops']} stops.")
    f.lines.append(f"The top {len(top)} causes account for {pct(share, 0)} of downtime.")
    f.lines.append(f"Longest single stop: {longest['duration_min']} min, {reason_label(longest['reason'])} on "
                   f"{longest['asset_id']} ({longest['cell_id']}), {date_label(longest['start_at'])} at {hhmm(longest['start_at'])}.")
    alerts = None
    if not (scope.date or scope.shift):
        cw = "WHERE cell_id = ?" if scope.cell else ""
        alerts = con.execute(f'SELECT count(*) FROM "Maint_Alerts" {cw}', [scope.cell] if scope.cell else []).fetchone()[0]
        f.lines.append(f"Machine alerts in the same period: {num(alerts)}. Alerts are warnings, not stops; "
                       "several alerts can describe one stop.")
    causes = ", ".join(f"{reason_label(r['reason'])} ({r['minutes']} min, {r['stops']} stops)" for r in top)
    f.plain = [
        f"**{label[0].upper() + label[1:]} lost {total} minutes to {n} cell stops.** The top causes were {causes}, "
        f"together {pct(share, 0)} of downtime.",
        f"The longest single stop was the {reason_label(longest['reason'])} on {longest['asset_id']} "
        f"({longest['duration_min']} min, {date_label(longest['start_at'])})."
        + (f" The {num(alerts)} machine alerts are warnings, not stops." if alerts is not None else ""),
    ]
    for r in top:
        f.fact(reason_label(r["reason"]).capitalize(), f"{r['minutes']} min")
    f.source("Prod_Stoppages", _stop_ids(con, scope), f"All {n} cell stops for {label}")
    return f


def quality(con: Con, scope: Scope) -> Facts:
    k = kpi_block(con, scope)
    if not k:
        return _no_production("quality", scope)
    label = scope_label(scope)
    f = Facts("quality", label)
    f.lines += [
        f"Scrap rate for {label}: {pct(k['scrap_rate'], 2)} ({num(k['scrap_qty'])} scrapped of {num(k['started_qty'])} units started). Target: at most 1.0%.",
        f"First-pass yield: {pct(k['quality'])}. Rework recovered {pct(k['rework_rate'], 2)} of units started.",
    ]
    f.plain = [f"**Scrap rate for {label} was {pct(k['scrap_rate'], 2)}** ({num(k['scrap_qty'])} of {num(k['started_qty'])} "
               f"units started). First-pass yield was {pct(k['quality'])}, and rework recovered a further "
               f"{pct(k['rework_rate'], 2)} of starts."]
    f.fact("Scrap rate", pct(k["scrap_rate"], 2))
    f.fact("First-pass yield", pct(k["quality"]))
    f.source("Prod_Hourly_Output", [], _hourly_note(con, scope) + ": started, first-pass good, rework and scrap")
    return f


def output_vs_plan(con: Con, scope: Scope) -> Facts:
    k = kpi_block(con, scope)
    if not k:
        return _no_production("output_vs_plan", scope)
    label = scope_label(scope)
    f = Facts("output_vs_plan", label)
    f.lines += [
        f"Output for {label}: {num(k['final_good_qty'])} final-good units against a plan of {num(k['planned_qty'])} "
        f"(plan attainment {pct(k['plan_attainment'])}; target 98%).",
        f"Units started: {num(k['started_qty'])}; scrapped: {num(k['scrap_qty'])}.",
    ]
    f.plain = [f"**{label[0].upper() + label[1:]} produced {num(k['final_good_qty'])} final-good units against a plan of "
               f"{num(k['planned_qty'])} ({pct(k['plan_attainment'])} attainment).** {num(k['started_qty'])} units were "
               f"started and {num(k['scrap_qty'])} were scrapped."]
    f.fact("Final good", num(k["final_good_qty"]))
    f.fact("Planned", num(k["planned_qty"]))
    f.fact("Attainment", pct(k["plan_attainment"]))
    f.source("Prod_Hourly_Output", [], _hourly_note(con, scope) + ": final_good_qty and planned_qty")
    return f


def maintenance(con: Con, scope: Scope) -> Facts:
    k = kpi_block(con, scope)
    if not k:
        return _no_production("maintenance", scope)
    label = scope_label(scope)
    f = Facts("maintenance", label)
    if not k["breakdowns"]:
        f.lines.append(f"No breakdown repairs are recorded for {label}.")
        f.plain.append(f"**No breakdown repairs are recorded for {label}.**")
        f.source("Maint_Breakdown_Repairs", [], f"Searched repairs linked to stops in {label}")
        return f
    ids = _stop_ids(con, scope)
    reps = _rows(con, """SELECT record_id, asset_id, (epoch(restored_at) - epoch(reported_at)) / 60.0 AS m
                         FROM "Maint_Breakdown_Repairs" WHERE list_contains(?, stop_id) ORDER BY m DESC, record_id""", [ids])
    worst = reps[0]
    f.lines += [
        f"Mean time to restore (MTTR) for {label}: {num(k['mttr_min'], 1)} min across {k['breakdowns']} breakdowns. Target: at most 15 min.",
        f"Mean time between breakdowns (MTBF): {num(k['mtbf_min'] / 60, 1)} h of run time.",
        f"Longest repair: {num(worst['m'])} min on {worst['asset_id']}.",
    ]
    f.plain = [f"**Mean time to restore for {label} was {num(k['mttr_min'], 1)} minutes across {k['breakdowns']} "
               f"breakdowns.** Mean time between breakdowns was {num(k['mtbf_min'] / 60, 1)} hours of run time; the longest "
               f"repair took {num(worst['m'])} minutes on {worst['asset_id']}."]
    f.fact("MTTR", f"{num(k['mttr_min'], 1)} min")
    f.fact("MTBF", f"{num(k['mtbf_min'] / 60, 1)} h")
    f.source("Maint_Breakdown_Repairs", [r["record_id"] for r in reps], "reported_at to restored_at")
    return f


def warnings(con: Con, scope: Scope, asset: str | None = None) -> Facts:
    ew = early_warning(con)
    assets = [a for a in ew["assets"] if (not asset or a["asset"] == asset) and (not scope.cell or a["cell"] == scope.cell)]
    label = asset or scope.cell or "the plant"
    f = Facts("early_warning", label)
    f.lines.append(f"Method: each robot reading of motor temperature and coolant flow is compared with the fleet baseline; "
                   f"readings more than {ew['z']} standard deviations away are flagged. {num(ew['total_readings'])} readings "
                   f"checked, {ew['flagged_readings']} flagged plant-wide.")
    if not assets:
        f.lines.append(f"No readings were flagged for {label} this week.")
        f.plain.append(f"**No early warnings were raised for {label} this week.** {num(ew['total_readings'])} robot readings "
                       f"were checked against the fleet's normal range.")
        f.source("Maint_Condition_Readings", [], f"All {num(ew['total_readings'])} hourly robot readings")
        return f
    for a in assets:
        ns = a["next_stop"]
        f.lines.append(f"{a['asset']} ({a['cell']}) was first flagged on {date_label(a['first_flag_at'])} at "
                       f"{hhmm(a['first_flag_at'])}, with {len(a['readings'])} flagged readings.")
        if ns:
            f.lines.append(f"Its next stop began at {hhmm(ns['start_at'])} ({ns['minutes']} min, {reason_label(ns['reason'])}): "
                           f"{ns['lead_time_min']} min after the first flag.")
        f.source("Maint_Condition_Readings", [r["record_id"] for r in a["readings"]], f"Flagged readings for {a['asset']}")
        if ns:
            f.source("Prod_Stoppages", [ns["record_id"]])
    a = assets[0]
    ns = a["next_stop"]
    f.plain.append(f"**{len(assets)} robot{'s were' if len(assets) > 1 else ' was'} flagged this week.** {a['asset']} was first "
                   f"flagged at {hhmm(a['first_flag_at'])} on {date_label(a['first_flag_at'])}"
                   + (f", {ns['lead_time_min']} minutes before its {reason_label(ns['reason'])} stop at {hhmm(ns['start_at'])}."
                      if ns else "."))
    f.plain.append(f"{ew['flagged_readings']} of {num(ew['total_readings'])} readings were outside the normal range "
                   f"(more than {ew['z']} standard deviations from the fleet baseline).")
    f.fact("Flagged robots", str(len(assets)))
    if ns:
        f.fact("Lead time", f"{ns['lead_time_min']} min")
    return f


def unsupported(question: str) -> Facts:
    f = Facts("unsupported", answerable=False)
    f.plain = [
        "**I can't answer that from the plant records I have.** Rather than guess, I'll say so.",
        "I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, "
        "how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the "
        "whole plant, a cell, a day or a shift.",
    ]
    return f


TOOLS = {
    "stop_event": "A specific stop or stops: what happened, why, how it was fixed (needs a cell, day, asset or stop reason)",
    "kpi_summary": "OEE, availability, performance, quality",
    "downtime_causes": "Downtime totals and the top causes of stops",
    "quality": "Scrap rate, first-pass yield, rework",
    "output_vs_plan": "Units produced against plan, plan attainment",
    "maintenance": "MTTR, MTBF, breakdown repair times",
    "early_warning": "Robots whose readings left the normal range before a stop",
    "unsupported": "Anything the plant records cannot answer",
}


def run_tool(con: Con, tool: str, scope: Scope, reason: str | None = None, asset: str | None = None,
             question: str = "") -> Facts:
    if tool == "stop_event":
        return stop_event(con, scope, reason, asset)
    if tool == "kpi_summary":
        return kpi_summary(con, scope)
    if tool == "downtime_causes":
        return downtime_causes(con, scope)
    if tool == "quality":
        return quality(con, scope)
    if tool == "output_vs_plan":
        return output_vs_plan(con, scope)
    if tool == "maintenance":
        return maintenance(con, scope)
    if tool == "early_warning":
        return warnings(con, scope, asset)
    return unsupported(question)
