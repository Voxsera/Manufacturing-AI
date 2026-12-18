"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { downloadReport, type ReportScope } from "@/lib/reports-api";

/** PDF and Excel download buttons for one report. */
export function ReportDownloads({
  scope,
  filename,
  size = "md",
}: {
  scope: ReportScope;
  filename: string;
  size?: "sm" | "md";
}) {
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const get = async (format: "pdf" | "xlsx") => {
    setBusy(format);
    setError(null);
    try {
      await downloadReport(scope, format, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The download failed.");
    } finally {
      setBusy(null);
    }
  };

  const icon = (format: "pdf" | "xlsx") =>
    busy === format ? (
      <Loader2 className="size-4 animate-spin" />
    ) : format === "pdf" ? (
      <FileText className="size-4" />
    ) : (
      <FileSpreadsheet className="size-4" />
    );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button size={size} onClick={() => void get("pdf")} disabled={busy !== null}>
          {icon("pdf")}
          Download PDF
        </Button>
        <Button size={size} variant="secondary" onClick={() => void get("xlsx")} disabled={busy !== null}>
          {icon("xlsx")}
          Download Excel
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
