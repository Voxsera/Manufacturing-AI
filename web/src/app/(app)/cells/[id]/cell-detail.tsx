"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { HourlyOutput } from "@/components/charts";
import { EventsList } from "@/components/events-list";
import { Card, CardHeader, PageHeader, StatusDot } from "@/components/ui";
import { dateLabel, formatKpi, getCell, KPI_DEFS, kpiStatus, num, snapshot } from "@/lib/data";
import { cn } from "@/lib/utils";

export function CellDetail({ id }: { id: string }) {
  const cell = getCell(id)!;
  // Default to the shift with the most downtime, so the interesting hour is visible first.
  const defaultKey = useMemo(() => {
    let best = cell.shifts[0];
    for (const s of cell.shifts) {
      const down = s.hours.reduce((a, h) => a + h.stop_min, 0);
      const bestDown = best.hours.reduce((a, h) => a + h.stop_min, 0);
      if (down > bestDown) best = s;
    }
    return best.shift_key;
  }, [cell]);
  const [shiftKey, setShiftKey] = useState(defaultKey);
  const current = cell.shifts.find((s) => s.shift_key === shiftKey) ?? cell.shifts[0];
  const events = snapshot.events.filter((e) => e.cell === cell.id);

  const cards = KPI_DEFS.filter((d) => ["oee", "availability", "performance", "quality", "scrap_rate", "mttr"].includes(d.key));

  return (
    <div className="space-y-6">
      <Link href="/cells" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ChevronLeft className="size-4" /> All cells
      </Link>
      <PageHeader
        title={`${cell.id} · ${cell.name}`}
        description={`${cell.robots} robots (${cell.spot} spot, ${cell.mig} MIG, ${cell.laser} laser, ${cell.handling} handling) · ${cell.operators} operators per shift · base cycle ${cell.base_cycle_sec} s`}
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((def) => {
          const st = kpiStatus(def, cell.kpis);
          return (
            <Card key={def.key} className="p-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-2">
                <StatusDot tone={st} /> {def.label}
              </p>
              <p className="num mt-1 text-xl font-semibold">{formatKpi(def, cell.kpis)}</p>
            </Card>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader
            title="Hourly output"
            subtitle={`${dateLabel(current.date)}, shift ${current.shift} · ${current.product_id} · bars = final good, dashed = plan`}
          />
          <div className="flex flex-wrap gap-1.5 px-5 pt-3">
            {cell.shifts.map((s) => {
              const down = s.hours.reduce((a, h) => a + h.stop_min, 0);
              return (
                <button
                  key={s.shift_key}
                  onClick={() => setShiftKey(s.shift_key)}
                  className={cn(
                    "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                    s.shift_key === current.shift_key
                      ? "border-signal bg-signal-soft text-signal-strong"
                      : "border-line text-ink-2 hover:border-line-strong",
                  )}
                >
                  {dateLabel(s.date).split(" ")[0]} S{s.shift}
                  {down > 0 && <span className="ml-1 text-bad">•</span>}
                </button>
              );
            })}
          </div>
          <div className="px-3 pb-4 pt-3">
            <HourlyOutput hours={current.hours} />
          </div>
          <dl className="grid grid-cols-3 gap-4 border-t border-line px-5 py-4 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Planned</dt>
              <dd className="num font-semibold">{num(current.hours.reduce((a, h) => a + h.planned, 0))}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Final good</dt>
              <dd className="num font-semibold">{num(current.hours.reduce((a, h) => a + h.good, 0))}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Stopped</dt>
              <dd className="num font-semibold">{current.hours.reduce((a, h) => a + h.stop_min, 0)} min</dd>
            </div>
          </dl>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Events this week" subtitle={`${events.length} for ${cell.id}`} />
          <div className="max-h-[420px] overflow-y-auto px-5 pb-2">
            {events.length ? (
              <EventsList events={events} />
            ) : (
              <p className="py-6 text-sm text-ink-3">No stops, gauge failures or shortages this week.</p>
            )}
          </div>
        </Card>
      </section>
    </div>
  );
}
