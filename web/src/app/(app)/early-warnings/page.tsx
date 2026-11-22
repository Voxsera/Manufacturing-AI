"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Radar } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { dateTimeLabel, num, reasonLabel, snapshot } from "@/lib/data";

const axis = { fontSize: 11, fill: "var(--text-3)" };

export default function EarlyWarningsPage() {
  const ew = snapshot.early_warning;
  const flow = ew.baseline.coolant_flow_lpm;
  const temp = ew.baseline.motor_temp_c;
  const flowLow = flow.mean - ew.z * flow.std;
  const tempHigh = temp.mean + ew.z * temp.std;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Early warnings"
        description="Robot condition readings compared with the fleet's normal range, linked to the stops that followed."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-ink-2">Readings checked</p>
          <p className="num mt-1 text-2xl font-semibold">{num(ew.total_readings)}</p>
          <p className="mt-1 text-xs text-ink-3">Hourly, every robot, every scheduled shift</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-2">Readings flagged</p>
          <p className="num mt-1 text-2xl font-semibold">{ew.flagged_readings}</p>
          <p className="mt-1 text-xs text-ink-3">More than {ew.z} standard deviations from normal</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-2">Stops warned in advance</p>
          <p className="num mt-1 text-2xl font-semibold">
            {ew.assets.filter((a) => a.next_stop).length} of {ew.assets.length}
          </p>
          <p className="mt-1 text-xs text-ink-3">No false alarms on any other robot this week</p>
        </Card>
      </div>

      {ew.assets.map((a) => {
        const stopAt = a.next_stop?.start_at.slice(11, 16);
        // The stop starts between hourly readings; mark the reading hour it falls in.
        const stopTick = stopAt ? `${stopAt.slice(0, 2)}:01` : undefined;
        return (
          <Card key={a.asset}>
            <CardHeader
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <Radar className="size-4 text-signal" /> {a.asset} · cell {a.cell}
                  {a.next_stop && (
                    <Badge tone="bad">
                      {reasonLabel(a.next_stop.reason)} · {a.next_stop.minutes} min stop
                    </Badge>
                  )}
                </span>
              }
              subtitle={`First flagged ${dateTimeLabel(a.first_flag_at)}${
                a.next_stop
                  ? ` · stop began ${a.next_stop.start_at.slice(11)} · warning lead time ${Math.floor(
                      a.next_stop.lead_time_min / 60,
                    )} h ${a.next_stop.lead_time_min % 60} min`
                  : ""
              }`}
            />
            <div className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-ink-2">Coolant flow (L/min)</p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={a.trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="at" tick={axis} tickLine={false} axisLine={false} />
                      <YAxis tick={axis} tickLine={false} axisLine={false} domain={[0, 8]} />
                      <ReferenceArea y1={0} y2={flowLow} fill="var(--bad)" fillOpacity={0.06} />
                      <ReferenceLine y={flowLow} stroke="var(--bad)" strokeDasharray="4 3" />
                      {stopTick && <ReferenceLine x={stopTick} stroke="var(--bad)" label={{ value: "stop", fontSize: 10, fill: "var(--bad)", position: "insideTopRight" }} />}
                      <Tooltip formatter={(v) => [`${v} L/min`, "Coolant flow"]} />
                      <Line dataKey="coolant_flow_lpm" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-ink-2">Motor temperature (°C)</p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={a.trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="at" tick={axis} tickLine={false} axisLine={false} />
                      <YAxis tick={axis} tickLine={false} axisLine={false} domain={[30, 85]} />
                      <ReferenceArea y1={tempHigh} y2={85} fill="var(--bad)" fillOpacity={0.06} />
                      <ReferenceLine y={tempHigh} stroke="var(--bad)" strokeDasharray="4 3" />
                      {stopTick && <ReferenceLine x={stopTick} stroke="var(--bad)" />}
                      <Tooltip formatter={(v) => [`${v} °C`, "Motor temperature"]} />
                      <Line dataKey="motor_temp_c" stroke="var(--chart-3)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            <div className="border-t border-line px-5 py-4">
              <p className="text-xs font-medium text-ink-2">Flagged readings</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink-3">
                    <tr>
                      <th className="py-1.5 font-medium">Time</th>
                      <th className="py-1.5 font-medium">Coolant flow</th>
                      <th className="py-1.5 font-medium">Motor temp</th>
                      <th className="py-1.5 font-medium">Source record</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-line">
                    {a.readings.map((r) => (
                      <tr key={r.record_id}>
                        <td className="py-1.5">{r.at.slice(11)}</td>
                        <td className="py-1.5">
                          {r.coolant_flow_lpm === null ? "–" : r.coolant_flow_lpm.toFixed(1)} L/min <span className="text-ink-3">(z {r.z_flow === null ? "–" : r.z_flow.toFixed(1)})</span>
                        </td>
                        <td className="py-1.5">
                          {r.motor_temp_c.toFixed(1)} °C <span className="text-ink-3">(z {r.z_temp.toFixed(1)})</span>
                        </td>
                        <td className="py-1.5 font-mono text-xs text-ink-2">{r.record_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        );
      })}

      <Card className="p-5">
        <div className="text-sm text-ink-2">
          <p className="font-medium text-ink">How this works today, and what comes next</p>
          <p className="mt-1">
            Today each reading is compared with the normal range of all {snapshot.meta.robots} robots (method:{" "}
            {ew.method}). Normal coolant flow is {flow.mean.toFixed(1)} ± {flow.std.toFixed(1)} L/min and motor
            temperature {temp.mean.toFixed(1)} ± {temp.std.toFixed(1)} °C. With months of plant history, trained models
            add fault-risk scores per robot, shortage risk and next-shift output forecasts.
          </p>
        </div>
      </Card>
    </div>
  );
}
