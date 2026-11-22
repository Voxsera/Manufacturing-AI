"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card, PageHeader, StatusDot } from "@/components/ui";
import { KPI_DEFS, kpiStatus, num, pct, snapshot } from "@/lib/data";

const OEE = KPI_DEFS.find((d) => d.key === "oee")!;

export default function CellsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Cells"
        description={`${snapshot.meta.cells} parallel final-assembly cells · ${snapshot.meta.robots} robots · week totals`}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {snapshot.cells.map((c) => {
          const status = kpiStatus(OEE, c.kpis);
          return (
            <Link key={c.id} href={`/cells/${c.id}`} className="group">
              <Card className="h-full p-5 transition-colors group-hover:border-signal/50">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold tracking-tight text-ink">{c.id}</p>
                    <p className="text-sm text-ink-2">{c.name}</p>
                  </div>
                  <ArrowUpRight className="size-4 text-ink-3 transition-colors group-hover:text-signal" />
                </div>
                <div className="mt-5 flex items-end justify-between">
                  <div>
                    <p className="text-xs text-ink-3">OEE</p>
                    <p className="num flex items-center gap-2 text-2xl font-semibold">
                      {pct(c.kpis.oee)} <StatusDot tone={status} />
                    </p>
                  </div>
                  <dl className="grid grid-cols-3 gap-4 text-right text-xs">
                    <div>
                      <dt className="text-ink-3">Good</dt>
                      <dd className="num font-medium text-ink">{num(c.kpis.final_good_qty)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-3">Stops</dt>
                      <dd className="num font-medium text-ink">{c.kpis.stops}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-3">Down</dt>
                      <dd className="num font-medium text-ink">{c.kpis.downtime_min} min</dd>
                    </div>
                  </dl>
                </div>
                <p className="mt-4 border-t border-line pt-3 text-xs text-ink-3">
                  {c.robots} robots · {c.spot} spot · {c.mig} MIG · {c.laser} laser · {c.handling} handling
                </p>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
