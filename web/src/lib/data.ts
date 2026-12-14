/**
 * Data access.
 *
 * Every number comes from the Signal backend (GET /api/snapshot), loaded once when the
 * website opens by DataProvider (src/lib/live-data.tsx). Until then, or if the backend
 * cannot be reached, the saved copy in src/data/snapshot.json is used, which
 * data/build_snapshot.py computed from the same workbook. The screens do not change.
 */
import raw from "@/data/snapshot.json";

export type ShiftFilter = "all" | "1" | "2";

export interface Kpis {
  oee: number;
  availability: number;
  performance: number;
  quality: number;
  scrap_rate: number;
  rework_rate: number;
  plan_attainment: number;
  planned_qty: number;
  started_qty: number;
  final_good_qty: number;
  scrap_qty: number;
  planned_min: number;
  run_min: number;
  downtime_min: number;
  stops: number;
  breakdowns: number;
  mttr_min: number | null;
  mtbf_min: number | null;
  gauge_ftp?: number;
  otd?: number;
  labour_productivity?: number;
  alerts?: number;
}

export interface DailyRow {
  date: string;
  all?: Kpis;
  "1"?: Kpis;
  "2"?: Kpis;
}

export interface HourPoint {
  hour: string;
  planned: number;
  good: number;
  scrap: number;
  stop_min: number;
}

export interface CellShift {
  shift_key: string;
  date: string;
  shift: number;
  product_id: string;
  hours: HourPoint[];
}

export interface Cell {
  id: string;
  name: string;
  robots: number;
  spot: number;
  mig: number;
  laser: number;
  handling: number;
  operators: number;
  base_cycle_sec: number;
  kpis: Kpis;
  heat: { date: string; oee: number | null; downtime_min: number | null }[];
  shifts: CellShift[];
}

export interface PlantEvent {
  id: string;
  at: string;
  cell: string;
  asset: string;
  type: "stop" | "gauge_fail" | "shortage";
  reason: string;
  minutes: number | null;
  scenario: string | null;
}

export interface TableInfo {
  name: string;
  department: string;
  row_meaning: string;
  purpose: string;
  stage: string;
  rows: number;
}

export interface Scenario {
  id: string;
  date: string;
  cell: string;
  shift: number;
  reason: string;
  minutes: number;
  asset: string;
  cause: string;
  action: string;
  stop_id: string;
}

export type EvidenceRecord = Record<string, string | number | null>;

export interface Evidence {
  stop: EvidenceRecord[];
  fault?: EvidenceRecord[];
  repair?: EvidenceRecord[];
  parts?: EvidenceRecord[];
  labour?: EvidenceRecord[];
  readings_before_stop?: EvidenceRecord[];
  shortage?: EvidenceRecord[];
  warehouse_stock?: EvidenceRecord[];
  gauge?: EvidenceRecord[];
  hold?: EvidenceRecord[];
  tool_repair?: EvidenceRecord[];
  adjustment?: EvidenceRecord[];
  fg_inventory: EvidenceRecord[];
  shift_output: { planned_qty: number; final_good_qty: number; stop_min: number };
}

export interface EarlyWarningAsset {
  asset: string;
  cell: string;
  first_flag_at: string;
  readings: {
    record_id: string;
    at: string;
    motor_temp_c: number;
    coolant_flow_lpm: number | null;
    z_temp: number;
    z_flow: number | null;
  }[];
  next_stop: {
    record_id: string;
    start_at: string;
    minutes: number;
    reason: string;
    lead_time_min: number;
  } | null;
  trend: { at: string; motor_temp_c: number; coolant_flow_lpm: number | null }[];
}

export interface Snapshot {
  meta: {
    plant: string;
    dataset: string;
    week_start: string;
    week_end: string;
    timezone: string;
    production_dates: string[];
    generated_at: string;
    tables: number;
    records: number;
    robots: number;
    cells: number;
  };
  plant: Record<ShiftFilter, Kpis>;
  daily: DailyRow[];
  cells: Cell[];
  pareto: { reason: string; minutes: number; stops: number }[];
  events: PlantEvent[];
  tables: TableInfo[];
  checks: { check: string; status: string; failures: number; detail: string }[];
  scenarios: Scenario[];
  evidence: Record<string, Evidence>;
  early_warning: {
    method: string;
    z: number;
    baseline: Record<string, { mean: number; std: number; readings: number }>;
    total_readings: number;
    flagged_readings: number;
    assets: EarlyWarningAsset[];
  };
}

/** The data every screen reads. Starts as the saved copy; replaced by live data on load. */
export const snapshot: Snapshot = structuredClone(raw) as unknown as Snapshot;

/** Swap in the data the backend returned. Called only by DataProvider, before screens render. */
export function applyLiveSnapshot(live: Snapshot) {
  Object.assign(snapshot, live);
}

/** Go back to the saved copy (used when the backend cannot be reached). */
export function applySavedSnapshot() {
  Object.assign(snapshot, structuredClone(raw) as unknown as Snapshot);
}

export function getCell(id: string): Cell | undefined {
  return snapshot.cells.find((c) => c.id.toLowerCase() === id.toLowerCase());
}

/* ---------- formatting ---------- */

export const pct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? "–" : `${(v * 100).toFixed(digits)}%`;

export const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined
    ? "–"
    : v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-01" -> "Tue". Parsed as a calendar date so the time zone cannot shift it. */
export function dayLabel(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return DAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "2026-09-01" -> "Tue 1 Sep" */
export function dateLabel(iso: string) {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${dayLabel(iso)} ${d} ${MONTH[m - 1]}`;
}

/** "2026-09-01 10:08" -> "Tue 1 Sep, 10:08" */
export function dateTimeLabel(s: string) {
  return `${dateLabel(s)}, ${s.slice(11, 16)}`;
}

export function reasonLabel(code: string) {
  const map: Record<string, string> = {
    CLAMP_FAULT: "Clamp fault",
    SENSOR_FAULT: "Sensor fault",
    WIRE_FEED: "Wire feed",
    COOLING_FAULT: "Cooling fault",
    MATERIAL_STARVED: "Material starved",
    QUALITY_HOLD: "Quality hold",
    LASER_OPTICS: "Laser optics",
  };
  return map[code] ?? code.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

/* ---------- KPI catalogue and default targets ---------- */

export type Direction = "higher" | "lower";

export interface KpiDef {
  key: string;
  label: string;
  short: string;
  formula: string;
  tables: string;
  target: number;
  direction: Direction;
  format: "pct" | "min" | "ratio";
  /** Read the value out of a KPI block */
  value: (k: Kpis) => number | null | undefined;
}

/**
 * Default targets are common automotive benchmarks. They are editable per plant
 * in Admin once the backend stage stores them.
 */
export const KPI_DEFS: KpiDef[] = [
  {
    key: "oee", label: "OEE", short: "Overall equipment effectiveness",
    formula: "Availability × Performance × Quality", tables: "Prod_Hourly_Output, Ref_Shift_Calendar",
    target: 0.85, direction: "higher", format: "pct", value: (k) => k.oee,
  },
  {
    key: "availability", label: "Availability", short: "Run time ÷ planned production time",
    formula: "run_min ÷ planned_min", tables: "Prod_Hourly_Output, Prod_Stoppages",
    target: 0.9, direction: "higher", format: "pct", value: (k) => k.availability,
  },
  {
    key: "performance", label: "Performance", short: "Ideal cycle time × units started ÷ run time",
    formula: "Σ(ideal_cycle_sec × started_qty) ÷ 60 ÷ run_min", tables: "Prod_Hourly_Output, Ref_Products",
    target: 0.95, direction: "higher", format: "pct", value: (k) => k.performance,
  },
  {
    key: "quality", label: "First-pass yield", short: "Good first time ÷ units started",
    formula: "first_pass_good_qty ÷ started_qty", tables: "Prod_Hourly_Output",
    target: 0.99, direction: "higher", format: "pct", value: (k) => k.quality,
  },
  {
    key: "plan_attainment", label: "Plan attainment", short: "Final good units ÷ planned units",
    formula: "final_good_qty ÷ planned_qty", tables: "Prod_Hourly_Output, Plan_Daily_Cell",
    target: 0.98, direction: "higher", format: "pct", value: (k) => k.plan_attainment,
  },
  {
    key: "scrap_rate", label: "Scrap rate", short: "Scrapped units ÷ units started",
    formula: "scrap_qty ÷ started_qty", tables: "Prod_Hourly_Output, QA_Scrap_Dispositions",
    target: 0.01, direction: "lower", format: "pct", value: (k) => k.scrap_rate,
  },
  {
    key: "downtime", label: "Downtime", short: "Cell stop minutes (alarms are not stops)",
    formula: "Σ Prod_Stoppages.duration_min", tables: "Prod_Stoppages",
    target: 0.02, direction: "lower", format: "min", value: (k) => k.downtime_min,
  },
  {
    key: "mttr", label: "MTTR", short: "Mean time to restore after a breakdown",
    formula: "mean(restored_at − reported_at)", tables: "Maint_Breakdown_Repairs",
    target: 15, direction: "lower", format: "min", value: (k) => k.mttr_min,
  },
];

/** Status of a KPI value against its target. Downtime is judged as a share of planned time. */
export function kpiStatus(def: KpiDef, k: Kpis): "good" | "warn" | "bad" {
  const v = def.value(k);
  if (v === null || v === undefined) return "warn";
  return valueStatus(def, def.key === "downtime" ? k.downtime_min / k.planned_min : v);
}

/** Status of a single value against a KPI's target (downtime as a share of planned time). */
export function valueStatus(def: KpiDef, v: number | null | undefined): "good" | "warn" | "bad" {
  if (v === null || v === undefined) return "warn";
  const t = def.target;
  if (def.direction === "higher") {
    if (v >= t) return "good";
    return v >= t * 0.95 ? "warn" : "bad";
  }
  if (v <= t) return "good";
  return v <= t * 1.5 ? "warn" : "bad";
}

export function formatKpi(def: KpiDef, k: Kpis): string {
  const v = def.value(k);
  if (def.format === "pct") return pct(v ?? null);
  if (def.key === "mttr") return v === null || v === undefined ? "–" : `${num(v, 1)} min`;
  return v === null || v === undefined ? "–" : `${num(v)} min`;
}

export function formatTarget(def: KpiDef): string {
  const sign = def.direction === "higher" ? "≥" : "≤";
  if (def.key === "downtime") return `${sign} ${pct(def.target, 0)} of planned time`;
  if (def.format === "pct") return `${sign} ${pct(def.target, def.target < 0.05 ? 1 : 0)}`;
  return `${sign} ${def.target} min`;
}
