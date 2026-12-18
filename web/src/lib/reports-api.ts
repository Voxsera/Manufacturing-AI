/**
 * Reports (PDF and Excel) from the backend.
 *
 * The backend builds every table with SQL, writes the files, and has the AI write only the
 * summary, which is checked against the calculated figures. The website just asks for a scope
 * (week, day or shift; whole plant or one cell) and downloads what comes back.
 */
import { apiFetch } from "@/lib/auth";
import type { Source } from "@/lib/ask-preview";

export interface ReportScope {
  date?: string | null;
  shift?: number | null;
  cell?: string | null;
}

export interface ReportOptions {
  dates: { date: string; label: string }[];
  shifts: { shift: number; label: string }[];
  cells: { id: string; name: string }[];
}

export interface ReportKpi {
  key: string;
  label: string;
  text: string;
  target: string;
  status: "good" | "warn" | "bad";
}

export interface ReportPreview {
  title: string;
  kind: "week" | "day" | "shift";
  period: string;
  subject: string;
  filename: string;
  scope: { cell: string | null; date: string | null; shift: number | null };
  summary: string[];
  summary_mode: "ai" | "calculated";
  fact_check: { passed: boolean; numbers_checked: number } | null;
  kpis: ReportKpi[];
  breakdown_title: string;
  causes: { label: string; minutes: number; stops: number; share: number }[];
  stops: { record_id: string }[];
  sources: Source[];
  generated_at: string;
}

/** Short description of a report, for buttons and answers */
export interface ReportRef {
  title: string;
  subject: string;
  period: string;
  filename: string;
  scope: { cell: string | null; date: string | null; shift: number | null };
}

function query(scope: ReportScope, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(extra);
  if (scope.date) p.set("date", scope.date);
  if (scope.shift) p.set("shift", String(scope.shift));
  if (scope.cell) p.set("cell", scope.cell);
  return p.toString();
}

async function detail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // not JSON
  }
  return res.status === 401 || res.status === 403
    ? "Your sign-in has expired. Sign in again to make reports."
    : "Signal could not make that report. Check that the backend is running.";
}

export async function reportOptions(): Promise<ReportOptions> {
  const res = await apiFetch("/api/reports/options");
  if (!res.ok) throw new Error(await detail(res));
  return (await res.json()) as ReportOptions;
}

export async function reportPreview(scope: ReportScope): Promise<ReportPreview> {
  const res = await apiFetch(`/api/reports/preview?${query(scope)}`);
  if (!res.ok) throw new Error(await detail(res));
  return (await res.json()) as ReportPreview;
}

/** Download the report file. The request carries the sign-in token, so a plain link would not work. */
export async function downloadReport(scope: ReportScope, format: "pdf" | "xlsx", filename: string): Promise<void> {
  const res = await apiFetch(`/api/reports/download?${query(scope, { format })}`);
  if (!res.ok) throw new Error(await detail(res));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
