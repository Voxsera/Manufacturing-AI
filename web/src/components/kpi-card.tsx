"use client";

import { ChevronDown } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { StatusDot } from "@/components/ui";
import { formatKpi, formatTarget, kpiStatus, type KpiDef, type Kpis } from "@/lib/data";
import { cn } from "@/lib/utils";

export function KpiCard({
  def,
  kpis,
  trend,
  open,
  onDrill,
}: {
  def: KpiDef;
  kpis: Kpis;
  /** One value per production day, for the sparkline */
  trend: (number | null)[];
  /** Whether this KPI's drill-down is open below the cards. */
  open: boolean;
  /** Opens or folds up the drill-down for this KPI. */
  onDrill: () => void;
}) {
  const status = kpiStatus(def, kpis);
  const data = trend.map((v, i) => ({ i, v }));
  const statusText = status === "good" ? "On target" : status === "warn" ? "Near target" : "Off target";

  return (
    <button
      type="button"
      onClick={onDrill}
      aria-expanded={open}
      title={open ? `Fold up ${def.label}` : `Drill into ${def.label}`}
      className={cn(
        "group flex w-full flex-col gap-3 rounded-xl border p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:border-signal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        open ? "border-signal bg-signal-soft" : "border-line bg-surface",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-2" title={def.short}>
            {def.label}
          </p>
          <p className="num mt-1 text-2xl font-semibold tracking-tight text-ink">{formatKpi(def, kpis)}</p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
            status === "good" && "bg-good-soft text-good",
            status === "warn" && "bg-warn-soft text-warn",
            status === "bad" && "bg-bad-soft text-bad",
          )}
        >
          <StatusDot tone={status} />
          {statusText}
        </span>
      </div>
      <div className="pointer-events-none h-9" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, bottom: 4, left: 0, right: 0 }}>
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <Line
              type="monotone"
              dataKey="v"
              stroke="var(--signal)"
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
        <span>Target {formatTarget(def)} · Mon–Sat trend</span>
        <span className="flex shrink-0 items-center gap-0.5 font-medium group-hover:text-signal">
          {open ? "Fold up" : "Drill down"}
          <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
        </span>
      </p>
    </button>
  );
}
