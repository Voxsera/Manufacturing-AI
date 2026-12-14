"use client";

import Link from "next/link";
import { ArrowRight, Radar } from "lucide-react";
import { DowntimePareto, OeeHeatmap, OutputByDay } from "@/components/charts";
import { Fragment, useState } from "react";
import { DrillDown } from "@/components/drill-down";
import { EventsList } from "@/components/events-list";
import { KpiCard } from "@/components/kpi-card";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { dateTimeLabel, KPI_DEFS, num, pct, snapshot } from "@/lib/data";
import { drillKpi, eventShift } from "@/lib/drill";
import { useSession } from "@/lib/session";

export default function DashboardPage() {
  // The KPI whose drill-down is open under the KPI cards.
  const [openKpi, setOpenKpi] = useState<string | null>(null);
  const { shift } = useSession();
  const k = snapshot.plant[shift];
  const shiftLabel = shift === "all" ? "all shifts" : `shift ${shift}`;
  const warning = snapshot.early_warning.assets[0];

  const trendFor = (key: string) =>
    snapshot.daily.map((d) => {
      const b = d[shift];
      if (!b) return null;
      const def = KPI_DEFS.find((x) => x.key === key)!;
      return def.value(b) ?? null;
    });

  const events =
    shift === "all"
      ? snapshot.events
      : snapshot.events.filter((e) => eventShift(e) === shift);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plant overview"
        description={
          <>
            {num(k.final_good_qty)} good units of {num(k.planned_qty)} planned · {k.stops} cell stops ·{" "}
            {num(k.downtime_min)} min downtime · {shiftLabel}
          </>
        }
      />

      {warning?.next_stop && (
        <Link
          href="/early-warnings"
          className="group flex flex-wrap items-center gap-3 rounded-xl border border-signal/30 bg-signal-soft px-4 py-3 text-sm"
        >
          <Radar className="size-4 text-signal" />
          <span className="font-medium text-ink">
            Early warning on {warning.asset}: coolant flow and motor temperature drifted from {warning.first_flag_at.slice(11)}
          </span>
          <span className="text-ink-2">
            · {Math.floor(warning.next_stop.lead_time_min / 60)} h {warning.next_stop.lead_time_min % 60} min before the{" "}
            {warning.next_stop.minutes}-minute stop on {dateTimeLabel(warning.next_stop.start_at).split(",")[0]}
          </span>
          <ArrowRight className="ml-auto size-4 text-signal transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}

      {/* grid-flow-row-dense: the full-width drill-down sits right under the row of the card that was
          clicked, and the cards after it fill that row first. */}
      <section
        className="grid grid-flow-row-dense grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Key performance indicators"
      >
        {KPI_DEFS.map((def) => (
          <Fragment key={def.key}>
          <KpiCard
            def={def}
            kpis={k}
            trend={trendFor(def.key)}
            open={openKpi === def.key}
            onDrill={() => setOpenKpi(openKpi === def.key ? null : def.key)}
          />
          {openKpi === def.key && (
            <DrillDown
              key={def.key}
              className="col-span-full"
              node={drillKpi(def.key, shift)}
              onClose={() => setOpenKpi(null)}
            />
          )}
          </Fragment>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="OEE by cell and day" subtitle="Click any number or cell to drill down" />
          <div className="p-5 pt-3">
            <OeeHeatmap />
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Downtime by cause" subtitle={`Pareto of ${snapshot.plant.all.stops} cell stops this week · click a cause to drill down`} />
          <div className="px-5 pb-5 pt-4">
            <DowntimePareto />
          </div>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Output vs plan" subtitle={`Final good units per day, ${shiftLabel} · click a day to drill down`} />
          <div className="px-3 pb-4 pt-2">
            <OutputByDay shift={shift} />
          </div>
          <dl className="grid grid-cols-3 gap-4 border-t border-line px-5 py-4 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Rework recovered</dt>
              <dd className="num mt-0.5 font-semibold">{pct(k.rework_rate)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">MTBF</dt>
              <dd className="num mt-0.5 font-semibold">{k.mtbf_min ? `${num(k.mtbf_min / 60, 1)} h` : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Machine alerts (not stops)</dt>
              <dd className="num mt-0.5 font-semibold">{num(snapshot.plant.all.alerts)}</dd>
            </div>
          </dl>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Recent events" subtitle="Stops, gauge failures and shortages, newest first" />
          <div className="max-h-[340px] overflow-y-auto px-5 pb-2">
            <EventsList events={events.slice(0, 15)} compact />
          </div>
        </Card>
      </section>
    </div>
  );
}
