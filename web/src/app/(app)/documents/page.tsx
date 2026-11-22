"use client";

import Link from "next/link";
import { ArrowUpRight, FileText, Upload } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { useSession } from "@/lib/session";

const DOCS = [
  {
    title: "BIW IT Process Guide",
    file: "/docs/BIW_IT_Process_Guide.pdf",
    pages: 27,
    kind: "Process guide",
    summary:
      "Plant process flows, the data contract and counting rules, the 19 acceptance checks, the trace exercises and the full sheet directory.",
    sections: [
      "Plant process flow: material to customer",
      "Gauge results and disposition",
      "Maintenance event and spare-part flow",
      "Data contract and counting rules",
      "Acceptance checks and scope",
      "Sheet-by-sheet directory",
    ],
  },
];

export default function DocumentsPage() {
  const { role } = useSession();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description="Procedures, manuals and guides that Signal searches when a question is about how, not how much."
        actions={
          role === "admin" ? (
            <Link
              href="/admin"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium hover:bg-surface-2"
            >
              <Upload className="size-4" /> Add documents
            </Link>
          ) : undefined
        }
      />

      {DOCS.map((d) => (
        <Card key={d.title}>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <FileText className="size-4 text-signal" /> {d.title}
              </span>
            }
            subtitle={`${d.kind} · PDF · ${d.pages} pages`}
            action={
              <a
                href={d.file}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium text-signal hover:text-signal-strong"
              >
                Open <ArrowUpRight className="size-4" />
              </a>
            }
          />
          <div className="grid gap-6 p-5 md:grid-cols-[1fr_1fr]">
            <p className="text-sm text-ink-2">{d.summary}</p>
            <ul className="space-y-1.5 text-sm">
              {d.sections.map((s) => (
                <li key={s} className="flex items-center gap-2 text-ink-2">
                  <span className="size-1.5 rounded-full bg-signal" /> {s}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      ))}

      <Card className="p-5">
        <p className="text-sm text-ink-2">
          Searching inside documents (for example, &ldquo;what are the counting rules for inventory?&rdquo;) arrives with the
          AI engine. Plant SOPs and robot manuals can be added at any time.
        </p>
      </Card>
    </div>
  );
}
