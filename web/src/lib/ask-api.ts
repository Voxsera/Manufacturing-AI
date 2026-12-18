/**
 * Ask Signal through the backend (POST /api/ask).
 *
 * The backend finds the facts with SQL, has the AI explain them, checks every number in
 * the AI's wording against those facts, and returns the answer with its sources. If the
 * backend cannot be reached, the built-in preview answers instead and says so.
 */
import { askPreview, type Answer, type AskRoute } from "@/lib/ask-preview";
import { apiFetch, clearTokens } from "@/lib/auth";
import { emit } from "@/lib/store";
import { safeStorage } from "@/lib/utils";
import type { ReportRef } from "@/lib/reports-api";

interface BackendAnswer {
  text: string[];
  facts: { label: string; value: string }[];
  sources: { table: string; records: (string | number)[]; note?: string }[];
  mode: "ai" | "fallback" | "no_data";
  model_id: string | null;
  fact_check: { passed: boolean; numbers_checked: number } | null;
  notes: string[];
  latency_ms: number;
  report?: ReportRef | null;
  route?: AskRoute & { router?: string };
}

/**
 * previous: what the last answer looked up, so a follow-up such as "now make one for Thursday"
 * or "what about C05?" keeps the same topic.
 */
export async function askSignal(question: string, previous?: AskRoute | null): Promise<Answer> {
  try {
    const res = await apiFetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(previous ? { question, previous } : { question }),
    });
    if (res.status === 401 || res.status === 403) {
      // Not signed in (or the sign-in ended): never fall back to a preview answer; go back to sign-in.
      safeStorage.remove("signal.role");
      clearTokens();
      setTimeout(emit, 2500);
      return {
        text: ["**You are not signed in.** Signal needs you to sign in again before it can answer. Taking you to the sign-in page…"],
        sources: [],
        mode: "no_data",
      };
    }
    if (!res.ok) throw new Error(`Ask answered ${res.status}`);
    const b = (await res.json()) as BackendAnswer;
    return {
      text: b.text.length ? b.text : ["The data does not contain an answer to that question."],
      facts: b.facts,
      sources: b.sources.map((s) => ({ ...s, records: s.records.map(String) })),
      mode: b.mode,
      numbersChecked: b.fact_check?.numbers_checked ?? 0,
      seconds: b.latency_ms / 1000,
      notes: b.notes,
      report: b.report ?? null,
      route: b.route && b.route.tool !== "unsupported"
        ? { tool: b.route.tool, cell: b.route.cell, date: b.route.date, shift: b.route.shift, reason: b.route.reason, asset: b.route.asset }
        : null,
    };
  } catch {
    return { ...askPreview(question), mode: "offline" };
  }
}

/** One line under each answer saying how it was produced. */
export function answerLabel(a: Answer): string {
  switch (a.mode) {
    case "ai":
      return `Written by AI · ${a.numbersChecked ?? 0} number${a.numbersChecked === 1 ? "" : "s"} checked against the records`;
    case "fallback":
      return "Calculated answer (the AI's wording was not used)";
    case "no_data":
      return "The plant records do not cover this question";
    case "offline":
      return "Backend offline · built-in preview answer";
    default:
      return "Preview answer";
  }
}
