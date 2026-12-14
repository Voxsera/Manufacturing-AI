/**
 * Ask Signal through the backend (POST /api/ask).
 *
 * The backend finds the facts with SQL, has the AI explain them, checks every number in
 * the AI's wording against those facts, and returns the answer with its sources. If the
 * backend cannot be reached, the built-in preview answers instead and says so.
 */
import { askPreview, type Answer } from "@/lib/ask-preview";
import { apiFetch } from "@/lib/auth";

interface BackendAnswer {
  text: string[];
  facts: { label: string; value: string }[];
  sources: { table: string; records: (string | number)[]; note?: string }[];
  mode: "ai" | "fallback" | "no_data";
  model_id: string | null;
  fact_check: { passed: boolean; numbers_checked: number } | null;
  notes: string[];
  latency_ms: number;
}

export async function askSignal(question: string): Promise<Answer> {
  try {
    const res = await apiFetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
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
