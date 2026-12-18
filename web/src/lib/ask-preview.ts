/**
 * Ask Signal, preview engine (frontend stage only).
 *
 * The real engine (backend stage) routes each question, writes guarded SQL, runs
 * it on DuckDB and has the AI model explain the evidence. Until then, this file
 * answers a fixed set of question types straight from the computed snapshot, so
 * every number shown is real and traceable. Anything else returns an honest
 * "not connected yet" reply instead of a guess.
 */
import {
  dateLabel,
  dateTimeLabel,
  getCell,
  num,
  pct,
  reasonLabel,
  snapshot,
  type EvidenceRecord,
  type Kpis,
} from "@/lib/data";
import type { ReportRef } from "@/lib/reports-api";

export interface Source {
  table: string;
  records: string[];
  note?: string;
}

export interface Answer {
  /** Paragraphs; **bold** is supported */
  text: string[];
  facts?: { label: string; value: string }[];
  sources: Source[];
  /** How the answer was produced: by the backend (ai, fallback, no_data) or in the browser */
  mode: "ai" | "fallback" | "no_data" | "preview" | "not_connected" | "offline";
  /** Backend answers only */
  numbersChecked?: number;
  seconds?: number;
  notes?: string[];
  /** Set when the answer is a report that can be downloaded */
  report?: ReportRef | null;
  /** What the backend looked up (topic, cell, day, shift), sent back with the next question for follow-ups */
  route?: AskRoute | null;
}

export interface AskRoute {
  tool: string;
  cell: string | null;
  date: string | null;
  shift: number | null;
  reason: string | null;
  asset: string | null;
}

function faultPhrase(code: string) {
  const l = reasonLabel(code).toLowerCase();
  return l.endsWith("fault") ? l : `${l} fault`;
}

const ids = (rows: EvidenceRecord[] | undefined) => (rows ?? []).map((r) => String(r.record_id));

function scenarioAnswer(id: string): Answer {
  const s = snapshot.scenarios.find((x) => x.id === id)!;
  const ev = snapshot.evidence[id];
  const stop = ev.stop[0];
  const out = ev.shift_output;
  const fgClose = ev.fg_inventory.map((r) => `${r.product_id} ${num(Number(r.closing_qty))}`).join(", ");
  const sources: Source[] = [{ table: "Prod_Stoppages", records: ids(ev.stop) }];
  const facts: Answer["facts"] = [
    { label: "Cell loss", value: `${stop.duration_min} min` },
    { label: "Stopped", value: `${String(stop.start_at).slice(11)}–${String(stop.end_at).slice(11)}` },
    { label: "Shift output", value: `${num(out.final_good_qty)} of ${num(out.planned_qty)} planned` },
  ];
  const text: string[] = [];

  if (id === "SC01" || id === "SC04") {
    const rp = ev.repair![0];
    const part = ev.parts?.[0];
    const lab = ev.labour?.[0];
    text.push(
      `**${s.cell} lost ${stop.duration_min} minutes on ${dateLabel(s.date)}, shift ${s.shift}.** Robot ${s.asset} stopped at ${String(stop.start_at).slice(11)} with a ${faultPhrase(String(stop.reason))} (${ev.fault?.[0]?.fault_code}: ${String(ev.fault?.[0]?.description).toLowerCase()}).`,
      `Work order ${rp.wo_id} was raised at ${String(rp.reported_at).slice(11)}; ${rp.technician_id} responded at ${String(rp.response_at).slice(11)}. Corrective action: ${String(rp.corrective_action).toLowerCase()}. The cell was restored at ${String(rp.restored_at).slice(11)}.` +
        (part ? ` Spare part ${part.spare_part_id} was issued ($${part.issue_cost_usd})` : "") +
        (lab ? ` and ${num(Number(lab.hours), 1)} labour hours were booked ($${num(Number(lab.labor_cost_usd), 2)}).` : "."),
    );
    // Only claim the readings "showed it coming" when the early-warning check actually flagged this robot.
    const flagged = snapshot.early_warning.assets.some((a) => a.asset === s.asset && a.next_stop?.record_id === s.stop_id);
    if (flagged && ev.readings_before_stop?.length) {
      const r = ev.readings_before_stop;
      const first = r[0];
      const last = r[r.length - 1];
      text.push(
        `The robot's readings show it coming: coolant flow fell from ${first.coolant_flow_lpm} L/min at ${String(first.sample_at).slice(11)} to ${last.coolant_flow_lpm} L/min at ${String(last.sample_at).slice(11)}, while motor temperature rose from ${first.motor_temp_c} °C to ${last.motor_temp_c} °C.`,
      );
      sources.push({ table: "Maint_Condition_Readings", records: ids(r) });
      facts.push({ label: "Coolant flow", value: `${first.coolant_flow_lpm} → ${last.coolant_flow_lpm} L/min` });
    }
    text.push(`Finished-goods stock covered the shortfall: day-end stock was ${fgClose}, so customer deliveries were protected.`);
    sources.push(
      { table: "Maint_Errors", records: ids(ev.fault) },
      { table: "Maint_Breakdown_Repairs", records: ids(ev.repair) },
    );
    if (ev.parts?.length) sources.push({ table: "Crib_Parts_Issues", records: ids(ev.parts) });
    if (ev.labour?.length) sources.push({ table: "Maint_Labor", records: ids(ev.labour) });
  }

  if (id === "SC02") {
    const sh = ev.shortage![0];
    const st = ev.warehouse_stock![0];
    text.push(
      `**${s.cell} lost ${stop.duration_min} minutes on ${dateLabel(s.date)}, shift ${s.shift}, because line-side stock ran out.** Component ${sh.material_id} was ${sh.short_qty} pieces short at the line from ${String(sh.start_at).slice(11)} to ${String(sh.end_at).slice(11)}.`,
      `This was a replenishment failure, not a stockout: the warehouse held ${num(Number(st.opening_qty))} of ${sh.material_id} that morning and closed the day at ${num(Number(st.closing_qty))}. Recorded cause: ${String(sh.cause).toLowerCase()}.`,
      `Finished-goods stock stayed healthy (day-end ${fgClose}).`,
    );
    facts.push({ label: "Warehouse stock", value: `${num(Number(st.opening_qty))} available` });
    sources.push(
      { table: "Materials_Shortages", records: ids(ev.shortage) },
      { table: "Materials_Inventory", records: ids(ev.warehouse_stock), note: "Day-end snapshot, not summed across days" },
    );
  }

  if (id === "SC03") {
    const fail = ev.gauge!.find((g) => g.result === "FAIL")!;
    const retest = ev.gauge!.find((g) => g.check_phase === "RETEST")!;
    const hold = ev.hold![0];
    const adj = ev.adjustment![0];
    text.push(
      `**${s.cell} failed its start-of-shift gauge check on ${dateLabel(s.date)}, shift ${s.shift}.** ${fail.characteristic} measured ${fail.actual_mm} mm against an upper limit of ${fail.upper_limit_mm} mm.`,
      `The cell was held for ${stop.duration_min} minutes (${String(stop.start_at).slice(11)}–${String(stop.end_at).slice(11)}), with ${hold.held_qty} sample parts on hold. Tooling adjusted the fixture locator from a ${adj.before_offset_mm} mm offset to ${adj.after_offset_mm} mm, and the retest at ${String(retest.checked_at).slice(11)} passed at ${retest.actual_mm} mm.`,
      `The original failed result is kept on record next to the retest, as the plant's rules require.`,
    );
    facts.push({ label: "Gauge reading", value: `${fail.actual_mm} → ${retest.actual_mm} mm` });
    sources.push(
      { table: "QA_Start_Shift_Gauges", records: ids(ev.gauge) },
      { table: "QA_Material_Holds", records: ids(ev.hold) },
      { table: "Tool_Repairs", records: ids(ev.tool_repair) },
      { table: "Tool_Fixture_Adjustments", records: ids(ev.adjustment) },
    );
  }

  sources.push(
    { table: "Prod_Hourly_Output", records: [], note: `Hourly rows for shift ${s.date}-${s.shift}-${s.cell}` },
    { table: "Warehouse_FG_Inventory", records: ids(ev.fg_inventory), note: "Day-end snapshot" },
  );
  return { text, facts, sources, mode: "preview" };
}

function kpiAnswer(k: Kpis, scope: string, sources: Source[]): Answer {
  const factors = [
    { name: "availability", v: k.availability, why: "stops took run time away" },
    { name: "performance", v: k.performance, why: "the cells ran slower than their ideal cycle times" },
    { name: "quality", v: k.quality, why: "first-pass rejects reduced good output" },
  ].sort((a, b) => a.v - b.v);
  const gap = factors[0];
  return {
    text: [
      `**OEE for ${scope} was ${pct(k.oee)}** (target 85%).`,
      `That is availability ${pct(k.availability)} × performance ${pct(k.performance)} × quality ${pct(k.quality)}. The largest gap is ${gap.name}: ${gap.why}. Downtime was ${num(k.downtime_min)} minutes across ${k.stops} cell stops.`,
    ],
    facts: [
      { label: "OEE", value: pct(k.oee) },
      { label: "Availability", value: pct(k.availability) },
      { label: "Performance", value: pct(k.performance) },
      { label: "Quality (FPY)", value: pct(k.quality) },
    ],
    sources,
    mode: "preview",
  };
}

const CELL_RE = /\bc\s?-?(0?[1-9]|10)\b/i;

export function askPreview(question: string): Answer {
  const q = question.toLowerCase();
  const cellMatch = q.match(CELL_RE);
  const cellId = cellMatch ? `C${cellMatch[1].padStart(2, "0")}` : null;

  // The four documented events
  if ((cellId === "C01" && /(stop|down|lost|loss|coolant|tuesday|happen|cause|why)/.test(q)) || /coolant/.test(q))
    return scenarioAnswer("SC01");
  if ((cellId === "C04" && /(stop|down|lost|short|material|wednesday|happen|cause|why)/.test(q)) || /shortage|starv/.test(q))
    return scenarioAnswer("SC02");
  if ((cellId === "C07" && /(gauge|fail|hold|datum|thursday|stop|happen|why)/.test(q)) || /gauge fail|datum/.test(q))
    return scenarioAnswer("SC03");
  if ((cellId === "C05" && /(laser|optic|friday|25|happen|why)/.test(q)) || /laser/.test(q)) return scenarioAnswer("SC04");

  // OEE
  if (/\boee\b|effectiveness/.test(q)) {
    if (cellId) {
      const c = getCell(cellId)!;
      return kpiAnswer(c.kpis, `${c.id} (${c.name}) this week`, [
        { table: "Prod_Hourly_Output", records: [], note: `All hourly rows for ${c.id}` },
        { table: "Prod_Stoppages", records: snapshot.events.filter((e) => e.cell === c.id && e.type === "stop").map((e) => e.id) },
      ]);
    }
    const shift = /shift\s?2|second shift/.test(q) ? "2" : /shift\s?1|first shift/.test(q) ? "1" : "all";
    return kpiAnswer(snapshot.plant[shift], shift === "all" ? "the plant this week" : `shift ${shift} this week`, [
      { table: "Prod_Hourly_Output", records: [], note: "All 824 hourly rows" },
      { table: "Ref_Shift_Calendar", records: [], note: "103 scheduled cell shifts" },
    ]);
  }

  // Downtime causes
  if (/downtime|stoppage|stops|biggest loss|top (cause|reason)|pareto/.test(q)) {
    const p = snapshot.pareto;
    const total = p.reduce((s, x) => s + x.minutes, 0);
    const top3 = p.slice(0, 3);
    return {
      text: [
        `**The plant lost ${total} minutes to ${snapshot.plant.all.stops} cell stops this week.** The top three causes were ${top3
          .map((x) => `${reasonLabel(x.reason).toLowerCase()} (${x.minutes} min, ${x.stops} stops)`)
          .join(", ")}, which together account for ${pct(top3.reduce((s, x) => s + x.minutes, 0) / total, 0)} of downtime.`,
        `The single longest stop was the ${reasonLabel("COOLING_FAULT").toLowerCase()} on C01 robot C01-R01 (42 min, Tuesday). Note: the ${num(snapshot.plant.all.alerts)} machine alerts are warnings, not stops; several alerts can describe one stop.`,
      ],
      facts: top3.map((x) => ({ label: reasonLabel(x.reason), value: `${x.minutes} min` })),
      sources: [{ table: "Prod_Stoppages", records: [], note: "All 35 cell stops" }],
      mode: "preview",
    };
  }

  // Scrap / quality
  if (/scrap|reject|first.pass|fpy|quality/.test(q)) {
    const k = cellId ? getCell(cellId)!.kpis : snapshot.plant.all;
    const scope = cellId ? cellId : "the plant";
    return {
      text: [
        `**Scrap rate for ${scope} this week was ${pct(k.scrap_rate, 2)}** (${num(k.scrap_qty)} of ${num(k.started_qty)} units started). First-pass yield was ${pct(k.quality)}, and rework recovered a further ${pct(k.rework_rate, 2)} of starts.`,
      ],
      facts: [
        { label: "Scrap rate", value: pct(k.scrap_rate, 2) },
        { label: "First-pass yield", value: pct(k.quality) },
      ],
      sources: [{ table: "Prod_Hourly_Output", records: [], note: "started, first-pass good, rework and scrap per hour" }],
      mode: "preview",
    };
  }

  // Output vs plan
  if (/output|produced|production|plan attainment|how many|units/.test(q)) {
    const k = cellId ? getCell(cellId)!.kpis : snapshot.plant.all;
    const scope = cellId ? cellId : "The plant";
    return {
      text: [
        `**${scope} produced ${num(k.final_good_qty)} final-good units against a plan of ${num(k.planned_qty)} (${pct(k.plan_attainment)} attainment).** ${num(k.started_qty)} units were started; ${num(k.scrap_qty)} were scrapped.`,
      ],
      facts: [
        { label: "Final good", value: num(k.final_good_qty) },
        { label: "Planned", value: num(k.planned_qty) },
        { label: "Attainment", value: pct(k.plan_attainment) },
      ],
      sources: [{ table: "Prod_Hourly_Output", records: [], note: "final_good_qty and planned_qty, summed at hour grain" }],
      mode: "preview",
    };
  }

  // MTTR
  if (/mttr|repair time|time to (repair|restore)|mtbf/.test(q)) {
    const k = snapshot.plant.all;
    return {
      text: [
        `**Mean time to restore was ${num(k.mttr_min ?? 0, 1)} minutes across ${k.breakdowns} breakdowns this week.** Mean time between breakdowns was ${num((k.mtbf_min ?? 0) / 60, 1)} hours of run time.`,
      ],
      facts: [
        { label: "MTTR", value: `${num(k.mttr_min ?? 0, 1)} min` },
        { label: "MTBF", value: `${num((k.mtbf_min ?? 0) / 60, 1)} h` },
      ],
      sources: [{ table: "Maint_Breakdown_Repairs", records: [], note: "reported_at to restored_at, 33 work orders" }],
      mode: "preview",
    };
  }

  return {
    text: [
      "I can't answer that one in this preview yet. The full AI engine, which writes and checks its own data queries across all 188 tables, connects in the next build stage.",
      "Right now you can ask about OEE, downtime causes, scrap, output against plan, repair times, or any of the documented events, for example why C01 stopped on Tuesday.",
    ],
    sources: [],
    mode: "not_connected",
  };
}

export const SUGGESTIONS = [
  "What caused the C01 downtime on Tuesday shift 1, and how long did we lose?",
  "Why did C04 stop on Wednesday morning?",
  "What happened at C07's gauge check on Thursday shift 2?",
  "What were the top causes of downtime this week?",
  "What was OEE for shift 2?",
  "What was the scrap rate for C05?",
  "Make me the shift 1 report for Tuesday",
];

export { dateTimeLabel };
