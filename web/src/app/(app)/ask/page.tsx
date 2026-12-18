"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, Database, ShieldCheck } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ReportDownloads } from "@/components/report-downloads";
import { SUGGESTIONS, type Answer, type AskRoute } from "@/lib/ask-preview";
import { answerLabel, askSignal } from "@/lib/ask-api";
import { cn } from "@/lib/utils";

type Assistant = "production" | "quality" | "maintenance" | "materials";

const ASSISTANTS: { value: Assistant; label: string }[] = [
  { value: "production", label: "Production" },
  { value: "quality", label: "Quality" },
  { value: "maintenance", label: "Maintenance" },
  { value: "materials", label: "Materials" },
];

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  answer?: Answer;
  /** Characters revealed so far, for the typing effect */
  shown?: number;
  /** True while waiting for the backend */
  pending?: boolean;
}

/** Renders **bold** segments inside a paragraph. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-ink">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function Sources({ answer }: { answer: Answer }) {
  const [open, setOpen] = useState(false);
  if (!answer.sources.length) return null;
  const records = answer.sources.reduce((n, s) => n + s.records.length, 0);
  return (
    <div className="mt-3 rounded-lg border border-line bg-surface-2/60">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-ink-2 hover:text-ink"
        aria-expanded={open}
      >
        <Database className="size-3.5" />
        Sources · {answer.sources.length} table{answer.sources.length === 1 ? "" : "s"}{records ? ` · ${records} record${records === 1 ? "" : "s"}` : ""}
        <ChevronDown className={cn("ml-auto size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="space-y-2 border-t border-line px-3 py-3">
          {answer.sources.map((s) => (
            <li key={s.table} className="text-xs">
              <span className="font-mono font-medium text-ink">{s.table}</span>
              {s.note && <span className="text-ink-3"> · {s.note}</span>}
              {s.records.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {s.records.map((r) => (
                    <span key={r} className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-2 ring-1 ring-line">
                      {r}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AskPage() {
  const [assistant, setAssistant] = useState<Assistant>("production");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const lastRoute = useRef<AskRoute | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    const userMsg: Message = { id: nextId.current++, role: "user", text: q };
    const botId = nextId.current++;
    setMessages((m) => [...m, userMsg, { id: botId, role: "assistant", text: "", pending: true }]);

    // The backend finds the facts, the AI explains them, and every number is checked.
    // The last answer's topic goes along, so "now for Thursday" is understood as a follow-up.
    const answer = await askSignal(q, lastRoute.current);
    if (answer.route) lastRoute.current = answer.route;
    const full = answer.text.join("\n\n");
    setMessages((m) => m.map((x) => (x.id === botId ? { ...x, text: full, answer, shown: 0, pending: false } : x)));

    // Reveal the answer progressively, like a streamed response.
    let shown = 0;
    timer.current = setInterval(() => {
      shown = Math.min(full.length, shown + 14);
      setMessages((m) => m.map((x) => (x.id === botId ? { ...x, shown } : x)));
      if (shown >= full.length) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setBusy(false);
      }
    }, 16);
  };

  const empty = messages.length === 0;

  return (
    <div className="mx-auto flex h-[calc(100vh-7.5rem)] max-w-3xl flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Ask Signal</h1>
          <p className="text-sm text-ink-2">Plain-English questions, exact answers from plant records.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5" role="radiogroup" aria-label="Assistant">
          {ASSISTANTS.map((a) => (
            <button
              key={a.value}
              role="radio"
              aria-checked={assistant === a.value}
              onClick={() => setAssistant(a.value)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium",
                assistant === a.value ? "bg-signal-soft text-signal-strong" : "text-ink-3 hover:text-ink",
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto rounded-xl border border-line bg-surface">
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
            <LogoMark size={44} />
            <h2 className="mt-4 text-lg font-semibold">What do you want to know about the plant?</h2>
            <p className="mt-1 max-w-md text-sm text-ink-2">
              Every answer shows the tables and records it came from. Signal never guesses a number.
            </p>
            <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => void ask(s)}
                  className="rounded-lg border border-line bg-surface px-3 py-2.5 text-left text-sm text-ink-2 transition-colors hover:border-signal/50 hover:text-ink"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6 p-5">
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-signal px-4 py-2.5 text-sm text-on-signal">{m.text}</p>
                </div>
              ) : (
                <div key={m.id} className="flex gap-3">
                  <LogoMark size={28} className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    {m.pending && (
                      <p className="flex items-center gap-2 text-sm text-ink-3">
                        <span className="caret inline-block h-4 w-1.5 bg-signal align-middle" />
                        Checking the plant records…
                      </p>
                    )}
                    <div className="space-y-2.5 text-sm leading-relaxed text-ink-2">
                      {m.text
                        .slice(0, m.shown ?? m.text.length)
                        .split("\n\n")
                        .map((p, i) => (
                          <p key={i}>
                            <Rich text={p} />
                          </p>
                        ))}
                      {(m.shown ?? 0) < m.text.length && <span className="caret inline-block h-4 w-1.5 bg-signal align-middle" />}
                    </div>
                    {(m.shown ?? 0) >= m.text.length && m.answer && (
                      <>
                        {m.answer.facts && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {m.answer.facts.map((f) => (
                              <span key={f.label} className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs">
                                <span className="text-ink-3">{f.label}</span>{" "}
                                <span className="num font-semibold text-ink">{f.value}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {m.answer.report && (
                          <div className="mt-3 rounded-lg border border-line bg-surface-2/60 p-3">
                            <p className="mb-2 text-xs text-ink-2">
                              <span className="font-medium text-ink">{m.answer.report.title}</span> · {m.answer.report.subject} ·{" "}
                              {m.answer.report.period}
                            </p>
                            <ReportDownloads scope={m.answer.report.scope} filename={m.answer.report.filename} size="sm" />
                          </div>
                        )}
                        <Sources answer={m.answer} />
                        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3">
                          {m.answer.mode === "ai" && <ShieldCheck className="size-3.5 text-good" />}
                          {answerLabel(m.answer)}
                          {m.answer.seconds !== undefined && ` · ${m.answer.seconds.toFixed(1)} s`}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              ),
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-surface p-2 focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/20">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(input);
              }
            }}
            rows={1}
            placeholder={`Ask the ${ASSISTANTS.find((a) => a.value === assistant)!.label.toLowerCase()} assistant…`}
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-ink-3"
            aria-label="Question"
          />
          <button
            type="submit"
            disabled={!input.trim() || busy}
            className="grid size-9 place-items-center rounded-lg bg-signal text-on-signal transition-colors hover:bg-signal-strong disabled:opacity-40"
            aria-label="Send"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-[11px] text-ink-3">Numbers are calculated from the plant records; the AI only puts them into words, and every number is checked.</p>
      </form>
    </div>
  );
}
