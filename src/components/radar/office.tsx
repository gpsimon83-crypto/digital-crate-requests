"use client";

import { useRef, useState } from "react";
import { FileUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/layout/grid";
import { cn } from "@/lib/utils";
import { parseChartCsv } from "@/lib/radar/csv";
import { chartLabel } from "@/lib/radar/charts";
import { DEFAULT_ORG, DEFAULT_WEIGHTS, WEIGHT_INFO, type OrgSettings, type RadarData, type Weights } from "@/lib/radar/state";

type Act = <T = Record<string, unknown>>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>;

/** Admin → Drive Radar → App settings: office-wide controls. */
export function OfficeSettings({ data, act }: { data: RadarData; act: Act }) {
  const org = data.org ?? DEFAULT_ORG;
  const [s, setS] = useState<OrgSettings>(org);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const chartIn = useRef<HTMLInputElement>(null);
  const office = data.snapshots.filter((x) => x.office);
  const charts = [...new Map(data.snapshots.filter((x) => x.territory === "US").map((x) => [`${x.source}::${x.chart}`, x])).values()];
  const run = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const save = () =>
    run(async () => {
      await act({ op: "org.settings", settings: s });
      return "Saved for everyone.";
    });

  return (
    <div className="grid gap-5 xl:grid-cols-2" data-tour="radar-office">
      <SectionCard title="Who can use Drive Radar" description="Admins can always open it, for any DJ, from Admin → Drive Radar.">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={s.enabledForDjs} onChange={(e) => setS({ ...s, enabledForDjs: e.target.checked })} className="mt-0.5 accent-[var(--gold)]" />
          <span>
            Let DJs use Drive Radar in the DJ portal
            <span className="block text-xs text-muted">When off, DJs see a note that the office has turned it off. Their data is kept.</span>
          </span>
        </label>
      </SectionCard>

      <SectionCard title="Default chart" description="Used for “Top 40 I'm Missing” until a DJ picks their own.">
        <select
          value={s.defaultChart ? `${s.defaultChart.source}::${s.defaultChart.chart}` : ""}
          onChange={(e) => {
            const [source, chart] = e.target.value.split("::");
            setS({ ...s, defaultChart: e.target.value ? { source, chart } : null });
          }}
          className="h-9 rounded-[10px] border border-black/15 bg-transparent px-2 text-sm"
          aria-label="Default chart"
        >
          <option value="">First US chart available</option>
          {charts.map((c) => (
            <option key={`${c.source}::${c.chart}`} value={`${c.source}::${c.chart}`}>
              {chartLabel(c)}
            </option>
          ))}
        </select>
      </SectionCard>

      <SectionCard title="Default scoring for every DJ" description="DJs start with these weights. Lock them to keep every DJ on the office scoring." className="xl:col-span-2">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={s.lockScoring} onChange={(e) => setS({ ...s, lockScoring: e.target.checked })} className="mt-0.5 accent-[var(--gold)]" />
          <span>
            Lock scoring: DJs use these weights and can&apos;t change them
            <span className="block text-xs text-muted">When unlocked, a DJ who saves their own scoring keeps theirs; everyone else follows these defaults.</span>
          </span>
        </label>
        <ul className="flex flex-col gap-3">
          {(Object.keys(WEIGHT_INFO) as (keyof Weights)[]).map((k) => (
            <li key={k} className="grid gap-1 sm:grid-cols-[200px_minmax(0,1fr)_56px] sm:items-center sm:gap-4">
              <label htmlFor={`ow-${k}`} className="text-sm font-medium">
                {WEIGHT_INFO[k].label}
              </label>
              <div>
                <input id={`ow-${k}`} type="range" min={0} max={5} step={0.5} value={s.defaultWeights[k]} onChange={(e) => setS({ ...s, defaultWeights: { ...s.defaultWeights, [k]: Number(e.target.value) } })} className="w-full accent-[var(--gold)]" />
                <p className="text-xs text-muted">{WEIGHT_INFO[k].explain}</p>
              </div>
              <span className="text-sm tabular-nums">×{s.defaultWeights[k]}</span>
            </li>
          ))}
          <li className="grid gap-1 sm:grid-cols-[200px_minmax(0,1fr)_56px] sm:items-center sm:gap-4">
            <label htmlFor="o-rising" className="text-sm font-medium">
              Counts as rising
            </label>
            <input id="o-rising" type="range" min={1} max={30} value={s.defaultRisingMin} onChange={(e) => setS({ ...s, defaultRisingMin: Number(e.target.value) })} className="w-full accent-[var(--gold)]" />
            <span className="text-sm tabular-nums">{s.defaultRisingMin}+</span>
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => void save()} data-testid="office-save">
            Save for everyone
          </Button>
          <Button variant="secondary" onClick={() => setS({ ...s, defaultWeights: DEFAULT_WEIGHTS, defaultRisingMin: 5 })}>
            Reset to defaults
          </Button>
          {org.updatedAt && (
            <span className="text-xs text-muted">
              Last saved {new Date(org.updatedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              {org.updatedBy ? ` by ${org.updatedBy}` : ""}
            </span>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Office charts (shared with every DJ)" description="Import a chart snapshot once and every DJ's Drive Radar uses it. A DJ's own import for the same chart and week takes priority for them." className="xl:col-span-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => chartIn.current?.click()}>
            <FileUp size={15} aria-hidden /> Import office chart snapshot
          </Button>
          <input
            ref={chartIn}
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            className="hidden"
            data-testid="office-chart-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                void run(async () => {
                  const { rows, problems } = parseChartCsv(await f.text());
                  if (!rows.length) throw new Error(problems[0]?.message ?? "No chart rows in that file.");
                  const r = await act<{ snapshots: { source: string; chart: string; date: string; entries: number }[] }>({ op: "office.charts.import", rows });
                  return `Shared with every DJ: ${r.snapshots.map((x) => `${x.source} ${x.chart} ${x.date} (${x.entries} songs)`).join(", ")}.`;
                });
            }}
          />
        </div>
        {!office.length ? (
          <p className="text-sm text-muted">No office charts yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-black/10 text-sm">
            {[...office].sort((a, b) => b.date.localeCompare(a.date)).map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <b>{chartLabel(x)}</b> · {x.date} · {x.entries.length} songs
                </span>
                <Button size="sm" variant="icon" aria-label={`Delete office ${x.source} ${x.date}`} onClick={() => void run(async () => (await act({ op: "office.charts.delete", id: x.id }), "Deleted."))}>
                  <Trash2 size={14} aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {msg && (
        <p className={cn("rounded-[10px] border px-3 py-2 text-sm xl:col-span-2", msg.ok ? "border-black/10" : "border-status-declined/40 bg-status-declined/10")} role={msg.ok ? "status" : "alert"} data-testid="office-message">
          {msg.text}
        </p>
      )}
    </div>
  );
}
