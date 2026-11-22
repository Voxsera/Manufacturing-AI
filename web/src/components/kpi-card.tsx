"use client";

import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { Card, StatusDot } from "@/components/ui";
import { formatKpi, formatTarget, kpiStatus, type KpiDef, type Kpis } from "@/lib/data";
import { cn } from "@/lib/utils";

export function KpiCard({
  def,
  kpis,
  trend,
}: {
  def: KpiDef;
  kpis: Kpis;
  /** One value per production day, for the sparkline */
  trend: (number | null)[];
}) {
  const status = kpiStatus(def, kpis);
  const data = trend.map((v, i) => ({ i, v }));
  const statusText = status === "good" ? "On target" : status === "warn" ? "Near target" : "Off target";

  return (
    <Card className="flex flex-col gap-3 p-4">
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
      <div className="h-9" aria-hidden>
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
      <p className="text-[11px] text-ink-3">
        Target {formatTarget(def)} · Mon–Sat trend
      </p>
    </Card>
  );
}
