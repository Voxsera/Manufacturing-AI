import Link from "next/link";
import { CircleAlert, Gauge, Package, Wrench } from "lucide-react";
import { Badge } from "@/components/ui";
import { dateTimeLabel, reasonLabel, type PlantEvent } from "@/lib/data";
import { cn } from "@/lib/utils";

const ICON = {
  stop: Wrench,
  gauge_fail: Gauge,
  shortage: Package,
} as const;

export function EventsList({ events, compact = false }: { events: PlantEvent[]; compact?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {events.map((e) => {
        const Icon = ICON[e.type] ?? CircleAlert;
        const long = e.minutes !== null && e.minutes >= 20;
        return (
          <li key={e.id} className={cn("flex items-start gap-3", compact ? "py-2.5" : "py-3")}>
            <span
              className={cn(
                "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg",
                e.type === "stop" ? (long ? "bg-bad-soft text-bad" : "bg-surface-2 text-ink-2") : "bg-warn-soft text-warn",
              )}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link href={`/cells/${e.cell}`} className="text-sm font-semibold text-ink hover:text-signal">
                  {e.cell}
                </Link>
                <span className="text-sm text-ink">{e.type === "stop" ? reasonLabel(e.reason) : e.reason}</span>
                {e.scenario && <Badge tone="signal">{e.scenario}</Badge>}
              </div>
              <p className="mt-0.5 text-xs text-ink-3">
                {dateTimeLabel(e.at)} · {e.asset}
              </p>
            </div>
            {e.minutes !== null && (
              <span className={cn("num shrink-0 text-sm font-medium", long ? "text-bad" : "text-ink-2")}>
                {e.minutes} min
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
