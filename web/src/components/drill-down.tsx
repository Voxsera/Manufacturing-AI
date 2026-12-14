"use client";

/**
 * Power BI-style drill-down that opens downwards, in place.
 *
 * Click a number on the dashboard and its parts drop down right underneath it. Click a part and
 * its own parts drop down underneath that, indented, and so on to the source records. Click the
 * same row again to fold it back up.
 */
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ChevronDown, Database, X } from "lucide-react";
import { StatusDot } from "@/components/ui";
import type { DrillGroup, DrillItem, DrillNode, Tone } from "@/lib/drill";
import { cn } from "@/lib/utils";

/** The top level, shown right under whatever was clicked. */
export function DrillDown({ node, onClose, className }: { node: DrillNode; onClose: () => void; className?: string }) {
  return (
    <div className={cn("drill-drop @container rounded-xl border border-signal/50 bg-surface p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-ink-3">{node.scope}</p>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="text-base font-semibold text-ink">{node.title}</h3>
            {node.value && <span className="num text-2xl font-semibold tracking-tight text-ink">{node.value}</span>}
            {node.tone && node.tone !== "neutral" && <ToneLabel tone={node.tone} />}
          </div>
          {(node.target || node.formula) && (
            <p className="mt-0.5 text-xs text-ink-3">
              {node.target && <>Target {node.target}</>}
              {node.target && node.formula && " · "}
              {node.formula}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fold up"
          title="Fold up"
          className="grid size-8 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>
      <Level node={node} />
    </div>
  );
}

/** Facts, breakdowns and sources of one level. Used for the top level and every level below it. */
function Level({ node, nested = false }: { node: DrillNode; nested?: boolean }) {
  return (
    <div className={cn("space-y-4", nested ? "pt-2" : "mt-4")}>
      {nested && (node.target || node.formula) && (
        <p className="text-[11px] text-ink-3">
          {node.target && <>Target {node.target}</>}
          {node.target && node.formula && " · "}
          {node.formula}
        </p>
      )}
      {node.facts && node.facts.length > 0 && (
        <dl className="flex flex-wrap gap-2">
          {node.facts.map((f) => (
            <div key={f.label} className="rounded-lg bg-surface-2 px-3 py-1.5">
              <dt className="text-[11px] text-ink-3">{f.label}</dt>
              <dd className="num text-sm font-semibold text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Top level with room to spare: breakdowns side by side. Lower levels stay in one column. */}
      <div className={cn("grid gap-4", !nested && "@2xl:grid-cols-2")}>
        {node.groups.map((g) => (
          <Group key={g.title} group={g} wide={nested || g.kind !== "bars"} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <Database className="size-3" /> {node.sources}
        </span>
        {node.link && (
          <Link href={node.link.href} className="inline-flex items-center gap-1 font-medium text-signal hover:underline">
            {node.link.label} <ArrowRight className="size-3" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** Where the next level hangs: indented, with a line down the left like a tree. */
function Below({ item }: { item: DrillItem }) {
  return (
    <div className="drill-drop mb-2 ml-3 border-l-2 border-signal/40 pl-4">
      <Level node={item.open!()} nested />
    </div>
  );
}

function ToneLabel({ tone }: { tone: Exclude<Tone, "neutral"> }) {
  const text = tone === "good" ? "On target" : tone === "warn" ? "Near target" : "Off target";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        tone === "good" && "bg-good-soft text-good",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "bad" && "bg-bad-soft text-bad",
      )}
    >
      <StatusDot tone={tone} />
      {text}
    </span>
  );
}

function Group({ group, wide }: { group: DrillGroup; wide: boolean }) {
  return (
    <section className={cn("min-w-0", wide && "@2xl:col-span-full")}>
      <div className="mb-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">{group.title}</h4>
        {group.note && <p className="text-[11px] text-ink-3">{group.note}</p>}
      </div>
      {group.items.length === 0 ? (
        <p className="text-sm text-ink-3">No records in this view.</p>
      ) : group.kind === "factors" ? (
        <Factors items={group.items} />
      ) : group.kind === "bars" ? (
        <Bars group={group} />
      ) : (
        <Records items={group.items} />
      )}
    </section>
  );
}

/** OEE = Availability × Performance × First-pass yield. The chosen factor drops down below the row. */
function Factors({ items }: { items: DrillItem[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = items.find((i) => i.key === open);
  return (
    <div>
      <div className="flex flex-wrap items-stretch gap-2">
        {items.map((it, i) => (
          <div key={it.key} className="flex flex-1 items-center gap-2">
            {i > 0 && <span className="text-lg font-semibold text-ink-3">×</span>}
            <button
              type="button"
              aria-expanded={open === it.key}
              onClick={() => setOpen(open === it.key ? null : it.key)}
              className={cn(
                "group flex min-w-[120px] flex-1 flex-col rounded-lg border p-3 text-left transition-colors",
                open === it.key ? "border-signal bg-signal-soft" : "border-line hover:border-signal",
              )}
            >
              <span className="flex items-center justify-between gap-2 text-xs font-medium text-ink-2">
                {it.label}
                {it.tone && it.tone !== "neutral" && <StatusDot tone={it.tone} />}
              </span>
              <span className="num mt-1 text-xl font-semibold text-ink">{it.display}</span>
              <span className="mt-1 flex items-center gap-1 text-[11px] text-ink-3 group-hover:text-signal">
                {open === it.key ? "Fold up" : "Drill down"}
                <ChevronDown className={cn("size-3 transition-transform", open === it.key && "rotate-180")} />
              </span>
            </button>
          </div>
        ))}
      </div>
      {chosen && (
        <div key={chosen.key} className="drill-drop ml-3 mt-2 border-l-2 border-signal/40 pl-4">
          <p className="pt-2 text-xs font-semibold text-ink">
            {chosen.label} <span className="num">{chosen.display}</span>
          </p>
          <Level node={chosen.open!()} nested />
        </div>
      )}
    </div>
  );
}

const BAR_TONE: Record<Tone, string> = {
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
  neutral: "bg-signal",
};

function Bars({ group }: { group: DrillGroup }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const vals = group.items.map((i) => i.value).filter((v): v is number => v !== null);
  const marks = group.target !== undefined ? [...vals, group.target] : vals;
  const hi = Math.max(...marks, 0);
  const min = Math.min(...marks);
  // Percentages: start the axis a little below the lowest value so a 2-point gap is visible.
  const lo = group.scale === "pct" ? Math.max(0, min - (hi - min) * 0.6 - 0.01) : 0;
  const span = hi - lo || 1;
  const at = (v: number) => `${Math.max(2, ((v - lo) / span) * 100)}%`;

  return (
    <div>
      {group.items.map((it) => {
        const isOpen = open.has(it.key);
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink">{it.label}</span>
              <span className="num shrink-0 font-medium text-ink">{it.display}</span>
            </div>
            {it.sub && <p className="truncate text-[11px] text-ink-3">{it.sub}</p>}
            <div className="relative mt-1 h-2 rounded-full bg-surface-2">
              {it.value !== null && (
                <div className={cn("h-2 rounded-full", BAR_TONE[it.tone ?? "neutral"])} style={{ width: at(it.value) }} />
              )}
              {group.target !== undefined && (
                <span className="absolute -top-0.5 h-3 w-px bg-ink" style={{ left: at(group.target) }} />
              )}
            </div>
          </>
        );
        if (!it.open)
          return (
            <div key={it.key} className="px-2 py-1.5">
              {row}
            </div>
          );
        return (
          <div key={it.key}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(it.key)}
              className={cn(
                "group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                isOpen ? "bg-signal-soft" : "hover:bg-surface-2",
              )}
            >
              <div className="min-w-0 flex-1">{row}</div>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-ink-3 transition-transform group-hover:text-signal",
                  isOpen && "rotate-180 text-signal",
                )}
              />
            </button>
            {isOpen && <Below item={it} />}
          </div>
        );
      })}
      {group.target !== undefined && (
        <p className="px-2 pt-1 text-[11px] text-ink-3">
          <span className="mr-1 inline-block h-2.5 w-px translate-y-0.5 bg-ink" /> target {(group.target * 100).toFixed(0)}%
        </p>
      )}
    </div>
  );
}

function Records({ items }: { items: DrillItem[] }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {items.map((it) => (
        <li key={it.key} className="flex items-baseline justify-between gap-3 px-3 py-2">
          <div className="min-w-0">
            <p className="num text-xs font-medium text-ink">{it.label}</p>
            {it.sub && <p className="truncate text-[11px] text-ink-3">{it.sub}</p>}
          </div>
          <span className="num shrink-0 text-sm font-medium text-ink">{it.display}</span>
        </li>
      ))}
    </ul>
  );
}
