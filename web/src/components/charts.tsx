"use client";

import Link from "next/link";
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
            <tr key={c.id}>
              <td className="pr-2">
                <Link href={`/cells/${c.id}`} className="group flex items-baseline gap-2">
                  <span className="font-semibold text-ink group-hover:text-signal">{c.id}</span>
                  <span className="truncate text-ink-3">{c.name}</span>
                </Link>
              </td>
              {c.heat.map((h) => (
                <td key={h.date} className="p-0">
                  <div
                    className={cn(
                      "num grid h-8 place-items-center rounded-md font-medium",
                      h.oee === null ? "text-ink-3" : "text-ink",
                    )}
                    style={{ background: heatColor(h.oee) }}
                    title={
                      h.oee === null
                        ? `${c.id} ${dayLabel(h.date)}: not scheduled`
                        : `${c.id} ${dayLabel(h.date)}: OEE ${pct(h.oee)}, downtime ${h.downtime_min} min`
                    }
                  >
                    {h.oee === null ? "–" : (h.oee * 100).toFixed(0)}
                  </div>
                </td>
              ))}
              <td className="p-0">
                <div className="num grid h-8 place-items-center rounded-md border border-line font-semibold">
                  {pct(c.kpis.oee)}
                </div>
              </td>
            </tr>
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

const PARETO_TOTAL = snapshot.pareto.reduce((s, p) => s + p.minutes, 0);
const PARETO_DATA = snapshot.pareto.map((p, i) => ({
  ...p,
  label: reasonLabel(p.reason),
  cum: snapshot.pareto.slice(0, i + 1).reduce((s, x) => s + x.minutes, 0) / PARETO_TOTAL,
}));

export function DowntimePareto() {
  const max = PARETO_DATA[0]?.minutes ?? 1;
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-2.5 text-sm">
        <span className="text-xs font-medium text-ink-3">Cause</span>
        <span className="text-right text-xs font-medium text-ink-3">Minutes</span>
        <span className="w-12 text-right text-xs font-medium text-ink-3">Cum.</span>
        {PARETO_DATA.map((p) => (
          <div key={p.reason} className="contents">
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-ink">{p.label}</span>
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
          </div>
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
  const data = snapshot.daily
    .map((d) => ({ date: d.date, k: d[shift] }))
    .filter((d) => d.k)
    .map((d) => ({ day: dayLabel(d.date), planned: d.k!.planned_qty, good: d.k!.final_good_qty, scrap: d.k!.scrap_qty }));
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -4, bottom: 0 }} barGap={2}>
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
                </TooltipBox>
              );
            }}
          />
          <Bar dataKey="planned" name="Planned" fill="var(--chart-2)" fillOpacity={0.45} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Bar dataKey="good" name="Final good" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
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
