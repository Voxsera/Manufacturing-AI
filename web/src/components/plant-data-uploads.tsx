"use client";

/**
 * Admin: upload a new plant workbook and see every upload so far.
 *
 * The file goes to the backend, which runs all validation checks on it. Only if every check passes is
 * it stored in S3 as the new live version and switched on; otherwise the current data stays live and
 * the failed checks are listed here. Every upload, accepted or rejected, is kept and shown in the log.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Cloud, LoaderCircle, Upload } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { apiFetch } from "@/lib/auth";
import { dateTimeLabel, num } from "@/lib/data";
import { useLiveData } from "@/lib/live-data";

interface LogRow {
  status: "accepted" | "rejected";
  live: boolean;
  version: string;
  size: number;
  uploaded_at: string;
  uploaded_by: string;
  original_name: string;
  checks: string;
}

interface UploadsInfo {
  enabled: boolean;
  bucket?: string;
  region?: string;
  source: Record<string, string>;
  history: LogRow[];
}

type Result =
  | { status: "accepted"; file: string; version: string; tables: number; records: number; checks_passed: number; checks_total: number; message: string }
  | { status: "rejected"; file: string; message: string; failed: { check: string; failures: number; detail: string }[] }
  | { status: "error"; message: string };

/** "2026-12-15T10:42:07Z" shown in the plant's local style, e.g. "Tue 15 Dec, 10:42 UTC" */
function when(iso: string) {
  return iso ? `${dateTimeLabel(iso.replace("T", " "))} UTC` : "–";
}

export function PlantDataUploads() {
  const { reload } = useLiveData();
  const input = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<UploadsInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await apiFetch("/api/admin/uploads");
      if (r.status === 403) throw new Error("Only Signal admins can see uploads.");
      if (!r.ok) throw new Error(`The backend answered ${r.status}.`);
      setInfo(await r.json());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "The backend could not be reached.");
    }
  }, []);

  useEffect(() => {
    // Load the change log once when the page opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  async function send(file: File) {
    setResult(null);
    setBusy(file.name);
    try {
      const body = new FormData();
      body.append("file", file);
      const r = await apiFetch("/api/admin/upload", { method: "POST", body });
      const json = await r.json().catch(() => ({}));
      if (r.ok) {
        setResult(json);
        await reload(); // every screen now shows the new file's numbers
      } else if (r.status === 422) {
        setResult(json);
      } else {
        setResult({ status: "error", message: json.detail ?? `The upload failed (${r.status}).` });
      }
    } catch {
      setResult({ status: "error", message: "The backend could not be reached. Nothing was changed." });
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
      void refresh();
    }
  }

  const src = info?.source ?? {};

  return (
    <Card>
      <CardHeader
        title="Plant data"
        subtitle="Upload a new week of data. Signal checks it first and only switches over if every check passes."
        action={
          <>
            <input
              ref={input}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f);
              }}
            />
            <Button size="sm" onClick={() => input.current?.click()} disabled={!!busy || !info?.enabled}>
              <Upload className="size-4" /> Upload workbook (.xlsx)
            </Button>
          </>
        }
      />

      <div className="space-y-4 p-5">
        {/* Where the live data comes from */}
        {info && (
          <div className="flex flex-wrap items-start gap-3 rounded-lg bg-surface-2 px-4 py-3 text-sm">
            <Cloud className="mt-0.5 size-4 shrink-0 text-signal" />
            {info.enabled ? (
              <div className="min-w-0">
                <p className="text-ink">
                  Live file: <span className="font-medium">{src["original-name"] ?? "plant-data.xlsx"}</span>
                  {src["uploaded-by"] && <> · uploaded by {src["uploaded-by"]}</>}
                  {src["uploaded-at"] && <> · {when(src["uploaded-at"])}</>}
                </p>
                <p className="mt-0.5 text-xs text-ink-3">
                  Stored in Amazon S3, bucket <span className="font-mono">{info.bucket}</span> ({info.region}). Private,
                  encrypted, and every version is kept.
                </p>
                {src.warning && <p className="mt-1 text-xs text-warn">{src.warning}</p>}
              </div>
            ) : (
              <p className="text-ink-2">
                S3 is not connected, so Signal reads the workbook on the server and uploads are off. Set
                SIGNAL_S3_BUCKET in the backend settings to switch them on.
              </p>
            )}
          </div>
        )}
        {loadError && <p className="text-sm text-bad">{loadError}</p>}

        {/* Progress and result of the last upload */}
        {busy && (
          <div className="flex items-center gap-3 rounded-lg border border-line px-4 py-3 text-sm text-ink-2">
            <LoaderCircle className="size-4 animate-spin text-signal" />
            Checking {busy}: loading every sheet and running all validation checks. This takes up to a minute.
          </div>
        )}
        {result?.status === "accepted" && (
          <div className="rounded-lg border border-good/40 bg-good-soft px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-good">
              <CircleCheck className="size-4" /> {result.file} is now live
            </p>
            <p className="mt-1 text-ink-2">
              {result.checks_passed} of {result.checks_total} checks passed · {result.tables} tables ·{" "}
              {num(result.records)} records. {result.message}
            </p>
          </div>
        )}
        {result?.status === "rejected" && (
          <div className="rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-bad">
              <CircleAlert className="size-4" /> {result.file} was not accepted
            </p>
            <p className="mt-1 text-ink-2">{result.message}</p>
            {result.failed.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {result.failed.map((c) => (
                  <li key={c.check} className="rounded-md bg-surface px-3 py-2">
                    <p className="font-medium text-ink">
                      {c.check} · {num(c.failures)} problem{c.failures === 1 ? "" : "s"}
                    </p>
                    <p className="text-xs text-ink-3">{c.detail}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-ink-3">The file is kept in the log below so it can be looked at later.</p>
          </div>
        )}
        {result?.status === "error" && (
          <p className="rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm text-bad">{result.message}</p>
        )}

        {/* Change log */}
        {info?.enabled && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">Upload log</h4>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-left text-xs text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">When</th>
                    <th className="px-3 py-2 font-medium">File</th>
                    <th className="px-3 py-2 font-medium">By</th>
                    <th className="px-3 py-2 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {info.history.map((h) => (
                    <tr key={`${h.status}-${h.version}`}>
                      <td className="whitespace-nowrap px-3 py-2 text-ink-2">{when(h.uploaded_at)}</td>
                      <td className="px-3 py-2">
                        <p className="text-ink">{h.original_name}</p>
                        <p className="text-xs text-ink-3">{num(h.size / 1024 / 1024, 1)} MB</p>
                      </td>
                      <td className="px-3 py-2 text-ink-2">{h.uploaded_by}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {h.status === "accepted" ? (
                            <Badge tone="good">Accepted</Badge>
                          ) : (
                            <Badge tone="bad">Rejected</Badge>
                          )}
                          {h.live && <Badge tone="signal">Live now</Badge>}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-3">{h.checks}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {info.history.length === 0 && <p className="p-4 text-center text-sm text-ink-3">No uploads yet.</p>}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
