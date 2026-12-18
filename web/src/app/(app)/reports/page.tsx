"use client";

import { useCallback, useEffect, useState } from "react";
import { FileBarChart, Loader2, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, Segmented } from "@/components/ui";
import { ReportDownloads } from "@/components/report-downloads";
import { useLiveData } from "@/lib/live-data";
import {
  reportOptions,
  reportPreview,
  type ReportOptions,
  type ReportPreview,
  type ReportScope,
} from "@/lib/reports-api";
import { cn } from "@/lib/utils";

type Period = "week" | "day" | "shift";

const PERIODS: { value: Period; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
  { value: "shift", label: "Shift" },
];

const STATUS = { good: "On target", warn: "Near target", bad: "Off target" } as const;

const select = "h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink";

function scopeOf(period: Period, date: string, shift: number, cell: string): ReportScope {
  return {
    date: period === "week" ? null : date,
    shift: period === "shift" ? shift : null,
    cell: cell || null,
  };
}

export default function ReportsPage() {
  const { loadedAt } = useLiveData();
  const [options, setOptions] = useState<ReportOptions | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("week");
  const [date, setDate] = useState("");
  const [shift, setShift] = useState(1);
  const [cell, setCell] = useState("");
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [scope, setScope] = useState<ReportScope>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useCallback(async (s: ReportScope) => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await reportPreview(s));
      setScope(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Signal could not make that report.");
    } finally {
      setBusy(false);
    }
  }, []);

  // Load what reports can cover, then open on this week's plant report. Runs again when new data goes live.
  useEffect(() => {
    let live = true;
    reportOptions()
      .then((o) => {
        if (!live) return;
        setOptions(o);
        setOffline(null);
        setDate((d) => d || o.dates[0]?.date || "");
        void create({});
      })
      .catch((e: unknown) => live && setOffline(e instanceof Error ? e.message : "Reports need the backend."));
    return () => {
      live = false;
    };
  }, [create, loadedAt]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="PDF and Excel reports for a week, a day or a shift. Every number comes from the plant records; the AI writes only the summary, and its numbers are checked."
      />

      {offline ? (
        <Card>
          <EmptyState icon={<FileBarChart className="size-8" />} title="Reports need the Signal backend">
            {offline}
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card className="p-4">
            <form
              className="flex flex-wrap items-end gap-x-5 gap-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void create(scopeOf(period, date, shift, cell));
              }}
            >
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-2">Period</p>
                <Segmented value={period} options={PERIODS} onChange={setPeriod} ariaLabel="Report period" />
              </div>
              {period !== "week" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-2">Day</span>
                  <select id="report-day" value={date} onChange={(e) => setDate(e.target.value)} className={select}>
                    {options?.dates.map((d) => (
                      <option key={d.date} value={d.date}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {period === "shift" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-2">Shift</span>
                  <select id="report-shift" value={shift} onChange={(e) => setShift(Number(e.target.value))} className={select}>
                    {options?.shifts.map((s) => (
                      <option key={s.shift} value={s.shift}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-ink-2">Cells</span>
                <select id="report-cell" value={cell} onChange={(e) => setCell(e.target.value)} className={select}>
                  <option value="">Whole plant</option>
                  {options?.cells.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={busy || !options}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                {busy ? "Making report…" : "Create report"}
              </Button>
            </form>
            {error && (
              <p role="alert" className="mt-3 text-sm text-bad">
                {error}
              </p>
            )}
          </Card>

          {preview ? (
            <Card className={cn("overflow-hidden transition-opacity", busy && "opacity-60")}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-signal px-5 py-4 text-on-signal">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-[0.2em] opacity-70">SIGNAL</p>
                  <h2 className="text-lg font-semibold">{preview.title}</h2>
                  <p className="text-sm opacity-75">
                    {preview.subject} · {preview.period}
                  </p>
                </div>
                <div className="rounded-lg bg-surface p-2">
                  <ReportDownloads scope={scope} filename={preview.filename} size="sm" />
                </div>
              </div>

              <div className="space-y-5 p-5">
                <div>
                  <p className="text-xs font-semibold text-ink-2">Summary</p>
                  <div className="mt-1.5 max-w-3xl space-y-2 text-sm leading-relaxed text-ink">
                    {preview.summary.map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3">
                    {preview.summary_mode === "ai" ? (
                      <>
                        <ShieldCheck className="size-3.5 text-good" />
                        Written by AI · {preview.fact_check?.numbers_checked ?? 0} numbers checked against the records
                      </>
                    ) : (
                      "Calculated summary (the AI was off or its wording did not pass the number check)"
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
                  {preview.kpis.map((k) => (
                    <div key={k.key} className="bg-surface p-3">
                      <p className="text-xs text-ink-2">{k.label}</p>
                      <p className="num mt-0.5 text-xl font-semibold">{k.text}</p>
                      <p className="text-[11px] text-ink-3">Target {k.target}</p>
                      <Badge tone={k.status} className="mt-1.5">
                        {STATUS[k.status]}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="grid gap-5 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-ink-2">Downtime by cause</p>
                    {preview.causes.length ? (
                      <ul className="mt-2 space-y-1.5">
                        {preview.causes.map((c, i) => (
                          <li key={c.label} className="grid grid-cols-[8.5rem_1fr_5.5rem] items-center gap-2 text-xs">
                            <span className="truncate text-ink-2">{c.label}</span>
                            <span className="h-2.5 rounded bg-surface-2">
                              <span
                                className={cn("block h-full rounded", i === 0 ? "bg-signal" : "bg-ink-3/60")}
                                style={{ width: `${(c.minutes / preview.causes[0].minutes) * 100}%` }}
                              />
                            </span>
                            <span className="num text-right text-ink">
                              {c.minutes} min · {c.stops}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-ink-2">No cell stops in this period.</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-ink-2">What the files contain</p>
                    <ul className="mt-2 space-y-1 text-sm text-ink-2">
                      <li>
                        <span className="font-medium text-ink">PDF:</span> summary, key figures against target, charts,{" "}
                        {preview.breakdown_title.toLowerCase()}, by cell, every stop with its cause and repair, sources.
                      </li>
                      <li>
                        <span className="font-medium text-ink">Excel:</span> the same figures as real numbers, one sheet per
                        topic, ready to filter, plus every record ID used.
                      </li>
                      <li className="text-xs text-ink-3">
                        {preview.stops.length} stop records · {preview.sources.length} source tables · made{" "}
                        {preview.generated_at}
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </Card>
          ) : busy ? (
            <Card>
              <EmptyState icon={<Loader2 className="size-6 animate-spin" />} title="Making this week's report…" />
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
