"use client";

import { Fragment, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DrillDown } from "@/components/drill-down";
import { drillCause, drillCell, drillCellDay, drillDay } from "@/lib/drill";
import { dayLabel, pct, reasonLabel, snapshot, type HourPoint } from "@/lib/data";
import { cn } from "@/lib/utils";

const axis = { fontSize: 11, fill: "var(--text-3)" };

function TooltipBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">{children}</div>
  );
}

/* ---------- OEE heatmap: cells x production days ---------- */

function heatColor(v: number | null) {
  if (v === null) return "var(--surface-2)";
  // At or above target: a monochrome ramp; below target gets the warm status tint.
  if (v < 0.83) return "var(--bad-soft)";
  if (v < 0.85) return "var(--warn-soft)";
  const t = Math.min(1, Math.max(0, (v - 0.85) / 0.06));
  return `color-mix(in oklab, var(--signal) ${Math.round(8 + t * 30)}%, var(--surface))`;
}

export function OeeHeatmap() {
  // The cell (and optionally the day) whose drill-down is open under its row.
  const [open, setOpen] = useState<{ cell: string; date?: string } | null>(null);
  const toggle = (cell: string, date?: string) =>
    setOpen((o) => (o && o.cell === cell && o.date === date ? null : { cell, date }));
  const dates = snapshot.meta.production_dates;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th className="w-40 text-left font-medium text-ink-3">Cell</th>
            {dates.map((d) => (
              <th key={d} className="font-medium text-ink-3">
                {dayLabel(d)}
              </th>
            ))}
            <th className="font-medium text-ink-3">Week</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.cells.map((c) => (
            <Fragment key={c.id}>
            <tr>
              <td className="pr-2">
                <button
                  type="button"
                  onClick={() => toggle(c.id)}
                  aria-expanded={open?.cell === c.id && !open.date}
                  title={`Drill into ${c.id}`}
                  className="group flex w-full items-baseline gap-2 text-left"
                >
                  <span className={cn("font-semibold group-hover:text-signal", open?.cell === c.id ? "text-signal" : "text-ink")}>
                    {c.id}
                  </span>
                  <span className="truncate text-ink-3">{c.name}</span>
                </button>
              </td>
              {c.heat.map((h) => (
                <td key={h.date} className="p-0">
                  <button
                    type="button"
                    disabled={h.oee === null}
                    onClick={() => toggle(c.id, h.date)}
                    aria-expanded={open?.cell === c.id && open.date === h.date}
                    className={cn(
                      "num grid h-8 w-full place-items-center rounded-md font-medium transition-shadow",
                      h.oee === null ? "text-ink-3" : "text-ink hover:ring-2 hover:ring-signal",
                      open?.cell === c.id && open.date === h.date && "ring-2 ring-signal",
                    )}
                    style={{ background: heatColor(h.oee) }}
                    title={
                      h.oee === null
                        ? `${c.id} ${dayLabel(h.date)}: not scheduled`
                        : `${c.id} ${dayLabel(h.date)}: OEE ${pct(h.oee)}, downtime ${h.downtime_min} min`
                    }
                  >
                    {h.oee === null ? "–" : (h.oee * 100).toFixed(0)}
                  </button>
                </td>
              ))}
              <td className="p-0">
                <button
                  type="button"
                  onClick={() => toggle(c.id)}
                  aria-expanded={open?.cell === c.id && !open.date}
                  className={cn(
                    "num grid h-8 w-full place-items-center rounded-md border font-semibold hover:border-signal",
                    open?.cell === c.id && !open.date ? "border-signal" : "border-line",
                  )}
                >
                  {pct(c.kpis.oee)}
                </button>
              </td>
            </tr>
            {open?.cell === c.id && (
              <tr>
                <td colSpan={dates.length + 2} className="pb-2 pt-1">
                  <DrillDown
                    key={`${c.id}-${open.date ?? "week"}`}
                    node={open.date ? drillCellDay(c.id, open.date) : drillCell(c.id)}
                    onClose={() => setOpen(null)}
                  />
                </td>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded" style={{ background: "var(--bad-soft)" }} /> below 83%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded" style={{ background: "var(--warn-soft)" }} /> 83–85%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded" style={{ background: heatColor(0.87) }} /> at or above 85% target
        </span>
        <span>· Saturday runs C01, C02 and C05 only</span>
      </div>
    </div>
  );
}

/* ---------- Downtime Pareto ---------- */

export function DowntimePareto() {
  const [open, setOpen] = useState<string | null>(null);
  // Built from the current data on every render (the data can change after a reload).
  const PARETO_TOTAL = snapshot.pareto.reduce((s, p) => s + p.minutes, 0);
  const PARETO_DATA = snapshot.pareto.map((p, i) => ({
    ...p,
    label: reasonLabel(p.reason),
    cum: snapshot.pareto.slice(0, i + 1).reduce((s, x) => s + x.minutes, 0) / PARETO_TOTAL,
  }));
  const max = PARETO_DATA[0]?.minutes ?? 1;
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-2.5 text-sm">
        <span className="text-xs font-medium text-ink-3">Cause</span>
        <span className="text-right text-xs font-medium text-ink-3">Minutes</span>
        <span className="w-12 text-right text-xs font-medium text-ink-3">Cum.</span>
        {PARETO_DATA.map((p) => (
          <Fragment key={p.reason}>
          <button
            type="button"
            aria-expanded={open === p.reason}
            onClick={() => setOpen(open === p.reason ? null : p.reason)}
            title={`Drill into ${p.label}`}
            className={cn(
              "group col-span-3 grid grid-cols-subgrid items-center rounded-md text-left",
              open === p.reason ? "bg-signal-soft" : "hover:bg-surface-2",
            )}
          >
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-ink group-hover:text-signal">{p.label}</span>
                <span className="shrink-0 text-xs text-ink-3">
                  {p.stops} stop{p.stops > 1 ? "s" : ""}
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface-2">
                <div
                  className="h-2 rounded-full bg-signal"
                  style={{ width: `${(p.minutes / max) * 100}%` }}
                />
              </div>
            </div>
            <span className="num text-right font-medium text-ink">{p.minutes}</span>
            <span className="num w-12 text-right text-ink-3">{pct(p.cum, 0)}</span>
          </button>
          {open === p.reason && (
            <DrillDown
              key={p.reason}
              className="col-span-3"
              node={drillCause(p.reason)}
              onClose={() => setOpen(null)}
            />
          )}
          </Fragment>
        ))}
      </div>
      <p className="mt-4 text-xs text-ink-3">
        Clamp and sensor faults cause {pct(PARETO_DATA[1]?.cum ?? 0, 0)} of all downtime: the first place to look.
      </p>
    </div>
  );
}

/* ---------- Output vs plan by day ---------- */

export function OutputByDay({ shift }: { shift: "all" | "1" | "2" }) {
  const [open, setOpen] = useState<string | null>(null);
  const data = snapshot.daily
    .map((d) => ({ date: d.date, k: d[shift] }))
    .filter((d) => d.k)
    .map((d) => ({ date: d.date, day: dayLabel(d.date), planned: d.k!.planned_qty, good: d.k!.final_good_qty, scrap: d.k!.scrap_qty }));
  return (
    <div>
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -4, bottom: 0 }}
          barGap={2}
          className="cursor-pointer"
          onClick={(state) => {
            const i = Number(state?.activeTooltipIndex);
            if (Number.isInteger(i) && data[i]) setOpen(open === data[i].date ? null : data[i].date);
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="day" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: number) => v.toLocaleString()} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as (typeof data)[number];
              return (
                <TooltipBox>
                  <p className="font-medium text-ink">{p.day}</p>
                  <p className="num text-ink-2">Planned {p.planned.toLocaleString()}</p>
                  <p className="num text-ink-2">Final good {p.good.toLocaleString()}</p>
                  <p className="num text-ink-3">Scrap {p.scrap}</p>
                  <p className="mt-1 text-signal">{open === p.date ? "Click to fold up" : "Click to drill down"}</p>
                </TooltipBox>
              );
            }}
          />
          <Bar dataKey="planned" name="Planned" fill="var(--chart-2)" fillOpacity={0.45} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Bar dataKey="good" name="Final good" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    {open && data.some((d) => d.date === open) && (
      <DrillDown key={open} className="mx-2 mt-2" node={drillDay(open, shift)} onClose={() => setOpen(null)} />
    )}
    </div>
  );
}

/* ---------- Hourly output for one cell shift ---------- */

export function HourlyOutput({ hours }: { hours: HourPoint[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={hours} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="hour" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as HourPoint;
              return (
                <TooltipBox>
                  <p className="font-medium text-ink">{p.hour}</p>
                  <p className="num text-ink-2">
                    Good {p.good} / plan {p.planned}
                  </p>
                  {p.scrap > 0 && <p className="num text-ink-3">Scrap {p.scrap}</p>}
                  {p.stop_min > 0 && <p className="num font-medium text-bad">Stopped {p.stop_min} min</p>}
                </TooltipBox>
              );
            }}
          />
          <Bar dataKey="good" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
          <Line dataKey="planned" stroke="var(--chart-3)" strokeDasharray="4 3" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
