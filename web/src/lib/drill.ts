/**
 * Drill-down levels for the dashboard, in the style of Power BI.
 *
 * Click a number and it splits into the parts it is made of:
 *   OEE → Availability × Performance × First-pass yield → by cell / by day → one cell on one day → the stop records.
 *   Downtime → by cause → by cell → the stop records.
 *
 * Nothing here invents a number. Every value is read from the snapshot the backend computed
 * (KPI blocks, hourly output records, stop records) or is a plain sum of those records.
 * Sums were checked against the backend totals: hourly records add up to the daily totals,
 * and stop records add up to the downtime shown in the heatmap and per shift.
 */
import {
  KPI_DEFS,
  dateLabel,
  dateTimeLabel,
  dayLabel,
  formatKpi,
  formatTarget,
  kpiStatus,
  num,
  pct,
  reasonLabel,
  snapshot,
  valueStatus,
  type Kpis,
  type KpiDef,
  type PlantEvent,
  type ShiftFilter,
} from "./data";

export type Tone = "good" | "warn" | "bad" | "neutral";

export interface DrillItem {
  key: string;
  label: string;
  sub?: string;
  /** Number used to size the bar. */
  value: number | null;
  display: string;
  tone?: Tone;
  /** Next level down, built only when clicked. */
  open?: () => DrillNode;
}

export interface DrillGroup {
  title: string;
  note?: string;
  /** factors: the parts a KPI is multiplied from. bars: a breakdown. records: source rows. */
  kind: "factors" | "bars" | "records";
  items: DrillItem[];
  /** Bars for percentages start near the lowest value so small gaps stay visible. */
  scale?: "pct" | "zero";
  /** Target line drawn across the bars. */
  target?: number;
}

export interface DrillNode {
  id: string;
  /** Short name for the breadcrumb trail. */
  crumb: string;
  /** Where we are, e.g. "Plant · this week · all shifts". */
  scope: string;
  title: string;
  value?: string;
  tone?: Tone;
  target?: string;
  formula?: string;
  facts?: { label: string; value: string }[];
  groups: DrillGroup[];
  /** Tables the numbers come from. */
  sources: string;
  link?: { href: string; label: string };
}

/* ---------- scopes ---------- */

type Scope =
  | { kind: "plant"; shift: ShiftFilter }
  | { kind: "day"; date: string; shift: ShiftFilter }
  | { kind: "cell"; cell: string };

const shiftText = (s: ShiftFilter) => (s === "all" ? "all shifts" : `shift ${s}`);

function scopeLabel(sc: Scope) {
  if (sc.kind === "plant") return `Plant · this week · ${shiftText(sc.shift)}`;
  if (sc.kind === "day") return `Plant · ${dateLabel(sc.date)} · ${shiftText(sc.shift)}`;
  const c = cellById(sc.cell);
  return `${sc.cell} ${c?.name ?? ""} · this week · all shifts`;
}

function scopeCrumb(sc: Scope) {
  if (sc.kind === "plant") return "";
  if (sc.kind === "day") return dayLabel(sc.date);
  return sc.cell;
}

function kpisFor(sc: Scope): Kpis | undefined {
  if (sc.kind === "plant") return snapshot.plant[sc.shift];
  if (sc.kind === "day") return snapshot.daily.find((d) => d.date === sc.date)?.[sc.shift];
  return cellById(sc.cell)?.kpis;
}

const cellById = (id: string) => snapshot.cells.find((c) => c.id === id);
const def = (key: string) => KPI_DEFS.find((d) => d.key === key)!;

/* ---------- record helpers ---------- */

/** Shift 1 runs 06:00–14:00, shift 2 from 14:00. */
export function eventShift(e: PlantEvent): "1" | "2" {
  return Number(e.at.slice(11, 13)) < 14 ? "1" : "2";
}

function stops(f: { cell?: string; date?: string; shift?: ShiftFilter; reason?: string }) {
  return snapshot.events.filter(
    (e) =>
      e.type === "stop" &&
      (!f.cell || e.cell === f.cell) &&
      (!f.date || e.at.slice(0, 10) === f.date) &&
      (!f.shift || f.shift === "all" || eventShift(e) === f.shift) &&
      (!f.reason || e.reason === f.reason),
  );
}

function stopsFor(sc: Scope, reason?: string) {
  if (sc.kind === "plant") return stops({ shift: sc.shift, reason });
  if (sc.kind === "day") return stops({ date: sc.date, shift: sc.shift, reason });
  return stops({ cell: sc.cell, reason });
}

/** Sum of the hourly output records for one cell and/or day and shift. */
function hourly(f: { cell?: string; date?: string; shift?: ShiftFilter }) {
  const t = { planned: 0, good: 0, scrap: 0, stop_min: 0 };
  for (const c of snapshot.cells) {
    if (f.cell && c.id !== f.cell) continue;
    for (const s of c.shifts) {
      if (f.date && s.date !== f.date) continue;
      if (f.shift && f.shift !== "all" && String(s.shift) !== f.shift) continue;
      for (const h of s.hours) {
        t.planned += h.planned;
        t.good += h.good;
        t.scrap += h.scrap;
        t.stop_min += h.stop_min;
      }
    }
  }
  return t;
}

function sumMinutes(list: PlantEvent[]) {
  return list.reduce((s, e) => s + (e.minutes ?? 0), 0);
}

function groupBy<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

function stopRecords(list: PlantEvent[]): DrillItem[] {
  return [...list]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((e) => ({
      key: e.id,
      label: e.id,
      sub: `${dateTimeLabel(e.at)} · ${e.asset} · ${reasonLabel(e.reason)}${e.scenario ? " · explained in Ask Signal" : ""}`,
      value: e.minutes,
      display: `${e.minutes ?? "–"} min`,
      tone: "neutral" as Tone,
    }));
}

/* ---------- KPI level ---------- */

function display(d: KpiDef, v: number | null | undefined) {
  if (v === null || v === undefined) return d.key === "mttr" ? "no breakdowns" : "–";
  if (d.format === "pct") return pct(v);
  return d.key === "mttr" ? `${num(v, 1)} min` : `${num(v)} min`;
}

function facts(key: string, k: Kpis): { label: string; value: string }[] {
  switch (key) {
    case "oee":
      // The three factors are shown as clickable tiles instead.
      return [{ label: "Good units", value: `${num(k.final_good_qty)} of ${num(k.planned_qty)}` }];
    case "availability":
      return [
        { label: "Planned time", value: `${num(k.planned_min)} min` },
        { label: "Run time", value: `${num(k.run_min)} min` },
        { label: "Downtime", value: `${num(k.downtime_min)} min` },
      ];
    case "performance":
      return [
        { label: "Units started", value: num(k.started_qty) },
        { label: "Run time", value: `${num(k.run_min)} min` },
      ];
    case "quality":
      return [
        { label: "Units started", value: num(k.started_qty) },
        { label: "Scrapped", value: num(k.scrap_qty) },
        { label: "Rework recovered", value: pct(k.rework_rate) },
      ];
    case "plan_attainment":
      return [
        { label: "Planned units", value: num(k.planned_qty) },
        { label: "Final good units", value: num(k.final_good_qty) },
      ];
    case "scrap_rate":
      return [
        { label: "Units started", value: num(k.started_qty) },
        { label: "Scrapped", value: num(k.scrap_qty) },
      ];
    case "downtime":
      return [
        { label: "Cell stops", value: num(k.stops) },
        { label: "Planned time", value: `${num(k.planned_min)} min` },
        { label: "Share of planned time", value: pct(k.downtime_min / k.planned_min) },
      ];
    case "mttr":
      return [
        { label: "Breakdowns", value: num(k.breakdowns) },
        { label: "MTBF", value: k.mtbf_min ? `${num(k.mtbf_min / 60, 1)} h` : "–" },
      ];
    default:
      return [];
  }
}

/** One KPI, in one scope, with everything it can be broken into. */
export function kpiNode(key: string, sc: Scope): DrillNode {
  const d = def(key);
  const k = kpisFor(sc);
  const crumbScope = scopeCrumb(sc);
  const node: DrillNode = {
    id: `kpi:${key}:${JSON.stringify(sc)}`,
    crumb: crumbScope ? `${d.label} · ${crumbScope}` : d.label,
    scope: scopeLabel(sc),
    title: d.label,
    formula: d.formula,
    sources: d.tables,
    groups: [],
  };
  if (!k) {
    node.value = "–";
    return node;
  }
  node.value = formatKpi(d, k);
  node.tone = kpiStatus(d, k);
  node.target = formatTarget(d);
  node.facts = facts(key, k);
  const isPct = d.format === "pct";

  // 1. What the KPI is made of.
  if (key === "oee") {
    node.groups.push({
      title: "Made of",
      kind: "factors",
      items: ["availability", "performance", "quality"].map((f) => {
        const fd = def(f);
        return {
          key: f,
          label: fd.label,
          sub: fd.short,
          value: fd.value(k) ?? null,
          display: formatKpi(fd, k),
          tone: kpiStatus(fd, k),
          open: () => kpiNode(f, sc),
        };
      }),
    });
  }

  // 2. Lost time, by cause (from the stop records).
  if (key === "availability" || key === "downtime") {
    const byReason = [...groupBy(stopsFor(sc), (e) => e.reason)]
      .map(([reason, list]) => ({ reason, list, min: sumMinutes(list) }))
      .sort((a, b) => b.min - a.min);
    if (byReason.length)
      node.groups.push({
        title: "Downtime by cause",
        kind: "bars",
        scale: "zero",
        items: byReason.map(({ reason, list, min }) => ({
          key: reason,
          label: reasonLabel(reason),
          sub: `${list.length} stop${list.length > 1 ? "s" : ""}`,
          value: min,
          display: `${num(min)} min`,
          tone: "neutral",
          open: () => causeNode(reason, sc),
        })),
      });
  }

  // 3. Spread across cells and days.
  if (sc.kind === "plant") {
    node.groups.push(byCellGroup(d, sc.shift));
    node.groups.push({
      title: "By day",
      kind: "bars",
      scale: isPct ? "pct" : "zero",
      target: isPct ? d.target : undefined,
      items: snapshot.daily
        .filter((row) => row[sc.shift])
        .map((row) => {
          const dk = row[sc.shift]!;
          const v = d.value(dk) ?? null;
          return {
            key: row.date,
            label: dateLabel(row.date),
            value: v,
            display: display(d, v),
            tone: kpiStatus(d, dk),
            open: () => kpiNode(key, { kind: "day", date: row.date, shift: sc.shift }),
          };
        }),
    });
  }

  if (sc.kind === "day") {
    if (key === "oee" || key === "downtime") {
      node.groups.push({
        title: "By cell",
        note: sc.shift === "all" ? undefined : "Cell figures for one day cover both shifts.",
        kind: "bars",
        scale: key === "oee" ? "pct" : "zero",
        target: key === "oee" ? d.target : undefined,
        items: snapshot.cells
          .map((c) => ({ c, h: c.heat.find((h) => h.date === sc.date) }))
          .filter(({ h }) => h && h.oee !== null)
          .map(({ c, h }) => {
            const v = key === "oee" ? h!.oee : h!.downtime_min;
            return {
              key: c.id,
              label: `${c.id} ${c.name}`,
              value: v,
              display: key === "oee" ? pct(v) : `${num(v)} min`,
              tone: key === "oee" ? valueStatus(d, v) : "neutral",
              open: () => cellDayNode(c.id, sc.date),
            };
          }),
      });
    } else if (key === "plan_attainment") {
      node.groups.push(planByCell(sc.shift, sc.date));
    }
    if (key === "downtime") node.groups.push({ title: "Stop records", kind: "records", items: stopRecords(stopsFor(sc)) });
  }

  if (sc.kind === "cell") {
    const c = cellById(sc.cell)!;
    if (key === "oee" || key === "downtime") {
      node.groups.push({
        title: "By day",
        kind: "bars",
        scale: key === "oee" ? "pct" : "zero",
        target: key === "oee" ? d.target : undefined,
        items: c.heat
          .filter((h) => h.oee !== null)
          .map((h) => {
            const v = key === "oee" ? h.oee : h.downtime_min;
            return {
              key: h.date,
              label: dateLabel(h.date),
              value: v,
              display: key === "oee" ? pct(v) : `${num(v)} min`,
              tone: key === "oee" ? valueStatus(d, v) : "neutral",
              open: () => cellDayNode(c.id, h.date),
            };
          }),
      });
    }
    if (key === "downtime" || key === "mttr")
      node.groups.push({ title: "Stop records", kind: "records", items: stopRecords(stopsFor(sc)) });
    node.link = { href: `/cells/${c.id}`, label: `Open ${c.id} for hours, shifts and robots` };
  }

  return node;
}

function byCellGroup(d: KpiDef, shift: ShiftFilter): DrillGroup {
  const isPct = d.format === "pct";
  if (d.key === "downtime") {
    return {
      title: "By cell",
      kind: "bars",
      scale: "zero",
      items: snapshot.cells
        .map((c) => ({ c, min: sumMinutes(stops({ cell: c.id, shift })) }))
        .sort((a, b) => b.min - a.min)
        .map(({ c, min }) => ({
          key: c.id,
          label: `${c.id} ${c.name}`,
          value: min,
          display: `${num(min)} min`,
          tone: "neutral",
          open: () => kpiNode("downtime", { kind: "cell", cell: c.id }),
        })),
    };
  }
  if (d.key === "plan_attainment" && shift !== "all") return planByCell(shift);
  const higher = d.direction === "higher";
  return {
    title: "By cell",
    note: shift === "all" ? undefined : "Cell figures cover the whole week, both shifts.",
    kind: "bars",
    scale: isPct ? "pct" : "zero",
    target: isPct ? d.target : undefined,
    items: snapshot.cells
      .map((c) => ({ c, v: d.value(c.kpis) ?? null }))
      // Worst first, so the cell to look at is at the top.
      .sort((a, b) => {
        if (a.v === null) return 1;
        if (b.v === null) return -1;
        return higher ? a.v - b.v : b.v - a.v;
      })
      .map(({ c, v }) => ({
        key: c.id,
        label: `${c.id} ${c.name}`,
        value: v,
        display: display(d, v),
        tone: v === null ? "neutral" : kpiStatus(d, c.kpis),
        open: () => kpiNode(d.key, { kind: "cell", cell: c.id }),
      })),
  };
}

/** Good units ÷ planned units per cell, summed from the hourly output records. */
function planByCell(shift: ShiftFilter, date?: string): DrillGroup {
  const d = def("plan_attainment");
  return {
    title: "By cell",
    note: "Good units ÷ planned units from the hourly output records.",
    kind: "bars",
    scale: "pct",
    target: d.target,
    items: snapshot.cells
      .map((c) => ({ c, t: hourly({ cell: c.id, date, shift }) }))
      .filter(({ t }) => t.planned > 0)
      .map(({ c, t }) => ({ c, t, v: t.good / t.planned }))
      .sort((a, b) => a.v - b.v)
      .map(({ c, t, v }) => ({
        key: c.id,
        label: `${c.id} ${c.name}`,
        sub: `${num(t.good)} of ${num(t.planned)} units`,
        value: v,
        display: pct(v),
        tone: valueStatus(d, v),
        open: date ? () => cellDayNode(c.id, date) : () => kpiNode("plan_attainment", { kind: "cell", cell: c.id }),
      })),
  };
}

/* ---------- cause level ---------- */

export function causeNode(reason: string, sc: Scope): DrillNode {
  const list = stopsFor(sc, reason);
  const min = sumMinutes(list);
  const groups: DrillGroup[] = [];
  if (sc.kind !== "cell") {
    const byCell = [...groupBy(list, (e) => e.cell)]
      .map(([cell, l]) => ({ cell, l, min: sumMinutes(l) }))
      .sort((a, b) => b.min - a.min);
    groups.push({
      title: "By cell",
      kind: "bars",
      scale: "zero",
      items: byCell.map(({ cell, l, min: m }) => ({
        key: cell,
        label: `${cell} ${cellById(cell)?.name ?? ""}`,
        sub: `${l.length} stop${l.length > 1 ? "s" : ""}`,
        value: m,
        display: `${num(m)} min`,
        tone: "neutral",
        open: () => causeNode(reason, { kind: "cell", cell }),
      })),
    });
    const byAsset = [...groupBy(list, (e) => e.asset)].map(([asset, l]) => ({ asset, l, min: sumMinutes(l) }));
    if (byAsset.length > 1)
      groups.push({
        title: "By machine",
        kind: "bars",
        scale: "zero",
        items: byAsset
          .sort((a, b) => b.min - a.min)
          .map(({ asset, l, min: m }) => ({
            key: asset,
            label: asset,
            sub: `${l.length} stop${l.length > 1 ? "s" : ""}`,
            value: m,
            display: `${num(m)} min`,
            tone: "neutral",
          })),
      });
  }
  groups.push({ title: "Stop records", kind: "records", items: stopRecords(list) });
  const crumbScope = scopeCrumb(sc);
  return {
    id: `cause:${reason}:${JSON.stringify(sc)}`,
    crumb: crumbScope ? `${reasonLabel(reason)} · ${crumbScope}` : reasonLabel(reason),
    scope: scopeLabel(sc),
    title: `${reasonLabel(reason)} stops`,
    value: `${num(min)} min`,
    facts: [
      { label: "Stops", value: num(list.length) },
      { label: "Average stop", value: list.length ? `${num(min / list.length, 1)} min` : "–" },
    ],
    groups,
    sources: "Prod_Stoppages",
    link: sc.kind === "cell" ? { href: `/cells/${sc.cell}`, label: `Open ${sc.cell} for hours, shifts and robots` } : undefined,
  };
}

/* ---------- one cell on one day ---------- */

export function cellDayNode(cellId: string, date: string): DrillNode {
  const c = cellById(cellId)!;
  const h = c.heat.find((x) => x.date === date);
  const d = def("oee");
  const shifts = c.shifts.filter((s) => s.date === date).sort((a, b) => a.shift - b.shift);
  const list = stops({ cell: cellId, date });
  const total = hourly({ cell: cellId, date });
  return {
    id: `cellday:${cellId}:${date}`,
    crumb: `${cellId} · ${dayLabel(date)}`,
    scope: `${cellId} ${c.name} · ${dateLabel(date)} · both shifts`,
    title: "OEE",
    value: h?.oee === null || !h ? "not scheduled" : pct(h.oee),
    tone: h?.oee == null ? "neutral" : valueStatus(d, h.oee),
    target: formatTarget(d),
    facts: [
      { label: "Good units", value: `${num(total.good)} of ${num(total.planned)}` },
      { label: "Scrapped", value: num(total.scrap) },
      { label: "Downtime", value: `${num(h?.downtime_min ?? 0)} min` },
    ],
    groups: [
      {
        title: "By shift",
        note: "Good units ÷ planned units from the hourly output records.",
        kind: "bars",
        scale: "pct",
        target: def("plan_attainment").target,
        items: shifts.map((s) => {
          const t = hourly({ cell: cellId, date, shift: String(s.shift) as ShiftFilter });
          const v = t.planned ? t.good / t.planned : null;
          return {
            key: s.shift_key,
            label: `Shift ${s.shift} · ${s.product_id}`,
            sub: `${num(t.good)} of ${num(t.planned)} units${t.stop_min ? ` · stopped ${t.stop_min} min` : ""}`,
            value: v,
            display: pct(v),
            tone: valueStatus(def("plan_attainment"), v),
          };
        }),
      },
      { title: "Stop records", kind: "records", items: stopRecords(list) },
    ],
    sources: "Prod_Hourly_Output, Prod_Stoppages",
    link: { href: `/cells/${cellId}`, label: `Open ${cellId} for the hour-by-hour view` },
  };
}

/* ---------- entry points used by the dashboard ---------- */

export const drillKpi = (key: string, shift: ShiftFilter) => kpiNode(key, { kind: "plant", shift });
export const drillCause = (reason: string) => causeNode(reason, { kind: "plant", shift: "all" });
export const drillCell = (cellId: string) => kpiNode("oee", { kind: "cell", cell: cellId });
export const drillCellDay = cellDayNode;
export const drillDay = (date: string, shift: ShiftFilter) => kpiNode("plan_attainment", { kind: "day", date, shift });
