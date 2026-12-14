"use client";

import { useMemo, useState } from "react";
import { CircleCheck, Search, Upload } from "lucide-react";
import { PlantDataUploads } from "@/components/plant-data-uploads";
import { Badge, Card, CardHeader, PageHeader, Segmented } from "@/components/ui";
import { formatTarget, KPI_DEFS, num, snapshot } from "@/lib/data";
import { DEMO_USERS, ROLE_LABEL, type Role } from "@/lib/session";

type Tab = "data" | "vault" | "checks" | "kpis" | "users";

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("data");
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("All");

  const departments = useMemo(
    () => ["All", ...Array.from(new Set(snapshot.tables.map((t) => t.department))).sort()],
    [],
  );
  const rows = snapshot.tables.filter(
    (t) =>
      (dept === "All" || t.department === dept) &&
      (query === "" ||
        t.name.toLowerCase().includes(query.toLowerCase()) ||
        t.purpose.toLowerCase().includes(query.toLowerCase())),
  );
  const passed = snapshot.checks.filter((c) => c.status === "PASS").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin"
        description={`${snapshot.meta.dataset} · ${snapshot.meta.tables} tables · ${num(snapshot.meta.records)} records · ${snapshot.meta.timezone}`}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-ink-2">Tables loaded</p>
          <p className="num mt-1 text-2xl font-semibold">{snapshot.meta.tables}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-2">Records</p>
          <p className="num mt-1 text-2xl font-semibold">{num(snapshot.meta.records)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-2">Validation checks</p>
          <p className="num mt-1 flex items-center gap-2 text-2xl font-semibold">
            {passed}/{snapshot.checks.length} <CircleCheck className="size-5 text-good" />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-2">Departments</p>
          <p className="num mt-1 text-2xl font-semibold">{departments.length - 1}</p>
        </Card>
      </div>

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        ariaLabel="Admin section"
        options={[
          { value: "data", label: "Plant data" },
          { value: "vault", label: "Data vault" },
          { value: "checks", label: "Validation" },
          { value: "kpis", label: "KPI definitions" },
          { value: "users", label: "Users" },
        ]}
      />

      {tab === "data" && <PlantDataUploads />}

      {tab === "vault" && (
        <Card>
          <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
            <div className="flex h-9 min-w-56 flex-1 items-center gap-2 rounded-lg border border-line-strong px-3">
              <Search className="size-4 text-ink-3" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tables"
                className="w-full bg-transparent text-sm outline-none"
                aria-label="Search tables"
              />
            </div>
            <select
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm"
              aria-label="Department"
            >
              {departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <button
              onClick={() => setTab("data")}
              title="Upload a new workbook in the Plant data tab"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-signal px-3.5 text-sm font-medium text-on-signal hover:bg-signal-strong"
            >
              <Upload className="size-4" /> Upload data
            </button>
          </div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface text-left text-xs text-ink-3">
                <tr className="border-b border-line">
                  <th className="px-4 py-2.5 font-medium">Table</th>
                  <th className="px-4 py-2.5 font-medium">Department</th>
                  <th className="px-4 py-2.5 font-medium">One row is</th>
                  <th className="px-4 py-2.5 text-right font-medium">Rows</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((t) => (
                  <tr key={t.name} className="hover:bg-surface-2/60">
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs font-medium text-ink">{t.name}</p>
                      <p className="mt-0.5 text-xs text-ink-3">{t.purpose}</p>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{t.department}</td>
                    <td className="px-4 py-2.5 text-ink-2">{t.row_meaning}</td>
                    <td className="num px-4 py-2.5 text-right">{num(t.rows)}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone="good">Validated</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="p-6 text-center text-sm text-ink-3">No tables match.</p>}
          </div>
          <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
            Showing {rows.length} of {snapshot.tables.length} tables
          </p>
        </Card>
      )}

      {tab === "checks" && (
        <Card>
          <CardHeader title="Acceptance checks" subtitle="Run on every data load; the load is rejected if any check fails" />
          <ul className="divide-y divide-line p-2">
            {snapshot.checks.map((c) => (
              <li key={c.check} className="flex items-start gap-3 px-3 py-3">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{c.check}</p>
                  <p className="text-xs text-ink-3">{c.detail}</p>
                </div>
                <Badge tone={c.status === "PASS" ? "good" : "bad"}>
                  {c.status} · {c.failures} failures
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "kpis" && (
        <Card>
          <CardHeader
            title="KPI definitions"
            subtitle="The exact formulas Signal uses. The AI never calculates; it explains these results."
          />
          <div className="overflow-x-auto p-2">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-3">
                <tr className="border-b border-line">
                  <th className="px-3 py-2.5 font-medium">KPI</th>
                  <th className="px-3 py-2.5 font-medium">Formula</th>
                  <th className="px-3 py-2.5 font-medium">Source tables</th>
                  <th className="px-3 py-2.5 font-medium">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {KPI_DEFS.map((d) => (
                  <tr key={d.key}>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-ink">{d.label}</p>
                      <p className="text-xs text-ink-3">{d.short}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-ink-2">{d.formula}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-ink-2">{d.tables}</td>
                    <td className="num px-3 py-2.5">{formatTarget(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
            Default targets are common automotive benchmarks. They become editable per plant, with every change logged,
            in the backend stage.
          </p>
        </Card>
      )}

      {tab === "users" && (
        <Card>
          <CardHeader title="Users and roles" subtitle="Preview accounts. Real sign-in and single sign-on arrive with the backend." />
          <ul className="divide-y divide-line p-2">
            {(Object.keys(DEMO_USERS) as Role[]).map((r) => (
              <li key={r} className="flex items-center gap-3 px-3 py-3">
                <span className="grid size-8 place-items-center rounded-full bg-signal-soft text-xs font-semibold text-signal-strong">
                  {DEMO_USERS[r].name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{DEMO_USERS[r].name}</p>
                  <p className="text-xs text-ink-3">
                    {DEMO_USERS[r].email} · {DEMO_USERS[r].title}
                  </p>
                </div>
                <Badge tone="signal">{ROLE_LABEL[r]}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
