"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileUp, FolderOpen, HardDrive, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/layout/grid";
import { uploadLibrary } from "@/lib/radar/client";
import { parseChartCsv, parseLibraryCsv, parseRequestCsv, toCsv } from "@/lib/radar/csv";
import { canPickFolder, pickDriveFolder, probeDrive, regainAccess, savedDriveFolder, scanFileList, scanHandle } from "@/lib/radar/drive-scan";
import { driveStatus } from "@/lib/radar/ops";
import { SAMPLE_LIBRARY, sampleCharts, sampleRequests } from "@/lib/radar/sample";
import type { RadarResult } from "@/lib/radar/engine";
import { DEFAULT_WEIGHTS, WEIGHT_INFO, type RadarData, type Weights } from "@/lib/radar/state";
import { versionLabel } from "@/lib/radar/versions";

type Act = <T = Record<string, unknown>>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>;

export function SourceBadge({ kind }: { kind: "live" | "manual" | "fixture" }) {
  const map = { live: ["Live", "border-status-approved/45 text-status-approved"], manual: ["Manual", "border-black/20 text-muted"], fixture: ["Test Fixture", "border-status-pending/50 bg-status-pending/10 text-status-pending"] } as const;
  return <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]", map[kind][1])}>{map[kind][0]}</span>;
}

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function LibraryIntake({ data, result, act }: { data: RadarData; result: RadarResult; act: Act }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [probe, setProbe] = useState<"ok" | "missing" | "no_permission" | "unknown">("unknown");
  const [handle, setHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const lastScan = data.state.imports.find((i) => i.kind === "scan" && i.id === data.state.current.scan) ?? null;
  const lastCsv = data.state.imports.find((i) => i.kind === "csv" && i.id === data.state.current.csv) ?? null;
  const drive = driveStatus(lastScan ? { at: lastScan.at, count: lastScan.count, root: lastScan.root } : null, probe);

  useEffect(() => {
    let live = true;
    void savedDriveFolder().then(async (h) => {
      if (!live) return;
      setHandle(h);
      const p = await probeDrive(h);
      if (live) setProbe(p);
    });
    return () => {
      live = false;
    };
  }, []);

  const report = (r: { import: { count: number; added: number; removed: number; unchanged: number } }, extra = "") =>
    setMsg({ ok: true, text: `Imported ${r.import.count.toLocaleString()} tracks: ${r.import.added.toLocaleString()} new, ${r.import.unchanged.toLocaleString()} unchanged, ${r.import.removed.toLocaleString()} no longer there.${extra} Your matching corrections were kept.` });

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      const name = (e as { name?: string })?.name;
      setMsg({ ok: false, text: name === "AbortError" ? "No folder picked." : name === "NotFoundError" ? "That drive isn't connected. Your last scan is still here." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  const importCsv = (file: File) =>
    run("csv", async () => {
      const { rows, problems } = parseLibraryCsv(await file.text());
      if (!rows.length) throw new Error(problems[0]?.message ?? "No tracks in that file.");
      const r = await uploadLibrary(act, rows, { kind: "csv", label: file.name }, (m) => setBusy(m));
      report(r, problems.length ? ` ${problems.length} rows skipped (missing title or artist).` : "");
    });

  const scanPicked = (h: FileSystemDirectoryHandle) =>
    run("scan", async () => {
      const rows = await scanHandle(h, (m) => setBusy(m));
      const r = await uploadLibrary(act, rows, { kind: "scan", label: `Drive scan: ${h.name}`, root: h.name }, (m) => setBusy(m));
      setProbe("ok");
      report(r);
    });

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <SectionCard icon={HardDrive} title="Scan a folder on your music drive" description="Read-only, on this computer. Reads each file's tags and name; nothing is renamed, retagged, moved or uploaded." data-tour="radar-scan">
        <p className={cn("rounded-[10px] border px-3 py-2 text-sm", drive.state === "disconnected" ? "border-status-pending/45 bg-status-pending/10" : drive.state === "connected" ? "border-status-approved/40 bg-status-approved/5" : "border-black/10")} role="status" data-testid="drive-status">
          {drive.label}
          {lastScan?.root ? <span className="text-muted"> · {lastScan.root}</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          {canPickFolder() ? (
            <>
              <Button
                variant="primary"
                disabled={!!busy}
                onClick={() =>
                  void run("pick", async () => {
                    const h = await pickDriveFolder();
                    setHandle(h);
                    await scanPicked(h);
                  })
                }
              >
                <FolderOpen size={15} aria-hidden /> {lastScan ? "Pick a folder" : "Pick your music folder"}
              </Button>
              {handle && (
                <Button
                  variant="secondary"
                  disabled={!!busy}
                  onClick={() =>
                    void run("rescan", async () => {
                      const p = await probeDrive(handle);
                      if (p === "missing") {
                        setProbe("missing");
                        throw new Error("That drive isn't connected. Your last scan is still here.");
                      }
                      if (p === "no_permission" && !(await regainAccess(handle))) throw new Error("Access wasn't allowed. Your last scan is still here.");
                      await scanPicked(handle);
                    })
                  }
                >
                  <RefreshCw size={15} aria-hidden /> Rescan {handle.name}
                </Button>
              )}
            </>
          ) : null}
          <Button variant={canPickFolder() ? "text" : "primary"} disabled={!!busy} onClick={() => folderInput.current?.click()}>
            <FolderOpen size={15} aria-hidden /> {canPickFolder() ? "Or choose a folder another way" : "Choose your music folder"}
          </Button>
          <input
            ref={folderInput}
            type="file"
            className="hidden"
            data-testid="folder-input"
            // @ts-expect-error: folder picking attribute
            webkitdirectory=""
            multiple
            onChange={(e) => {
              const files = e.target.files;
              if (!files?.length) return;
              void run("folder", async () => {
                const { rows, root } = await scanFileList(files, (m) => setBusy(m));
                if (!rows.length) throw new Error("No audio files in that folder.");
                const r = await uploadLibrary(act, rows, { kind: "scan", label: `Drive scan: ${root}`, root }, (m) => setBusy(m));
                report(r);
              });
              e.target.value = "";
            }}
          />
        </div>
        <p className="text-xs text-muted">The folder picker works in Chrome and Edge. Other browsers use &ldquo;Choose your music folder&rdquo;, which also reads files where they are. Your browser may still say it&apos;s &ldquo;uploading&rdquo;; only the tags and file names reach Drive Radar.</p>
      </SectionCard>

      <SectionCard icon={FileUp} title="Import a library CSV" description="Columns: Title, Artist, and optional Version, BPM and File Path. A new import replaces the last CSV; corrections you made stay." data-tour="radar-csv">
        {lastCsv && (
          <p className="text-sm">
            Current CSV: <b>{lastCsv.label}</b> · {lastCsv.count.toLocaleString()} tracks · {fmt(lastCsv.at)} {lastCsv.origin === "fixture" && <SourceBadge kind="fixture" />}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!!busy} onClick={() => csvInput.current?.click()}>
            <FileUp size={15} aria-hidden /> {lastCsv ? "Reimport CSV" : "Import CSV"}
          </Button>
          <input ref={csvInput} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" data-testid="library-csv-input" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importCsv(f);
            e.target.value = "";
          }} />
          <Button variant="text" onClick={() => download("drive-radar-library-sample.csv", toCsv([["Title", "Artist", "Version", "BPM", "File Path"], ...SAMPLE_LIBRARY.map((r) => [r.title, r.artist, r.versionRaw, r.bpm, r.filePath])]))}>
            <Download size={15} aria-hidden /> Sample CSV
          </Button>
        </div>
      </SectionCard>

      {(busy || msg) && (
        <p className={cn("rounded-[10px] border px-3 py-2 text-sm xl:col-span-2", msg && !msg.ok ? "border-status-declined/40 bg-status-declined/10" : "border-black/10")} role={msg && !msg.ok ? "alert" : "status"} data-testid="library-message">
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" aria-hidden /> {busy.length > 8 ? busy : "Working…"}
            </span>
          ) : (
            msg?.text
          )}
        </p>
      )}

      <SectionCard title={`Possible matches to review (${result.review.length})`} description="Close titles or the same title by another artist. Your answer is kept for later imports." data-tour="radar-review-list">
        {!result.review.length ? (
          <p className="text-sm text-muted">Nothing to review.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {result.review.slice(0, 50).map((u) => (
              <li key={u.trackId + u.songKey} className="rounded-[10px] border border-black/10 p-2.5 text-sm">
                <p>
                  Is <b>{u.label}</b> the same as <b>{u.artist} – {u.title}</b>? <span className="text-muted">{u.note}</span>
                </p>
                <div className="mt-1.5 flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => void act({ op: "correction.add", correction: { kind: "link", fingerprint: u.fingerprint, songKey: u.songKey } })}>
                    Same song
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void act({ op: "correction.add", correction: { kind: "not_same", fingerprint: u.fingerprint, songKey: u.songKey } })}>
                    Different song
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title={`Likely duplicates (${result.duplicates.length})`} description="The same song in the same version more than once. Different versions are never counted as duplicates. Nothing is deleted." data-tour="radar-duplicates">
        {!result.duplicates.length ? (
          <p className="text-sm text-muted">No duplicates found.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {result.duplicates.slice(0, 50).map((d) => (
              <li key={d.key} className="rounded-[10px] border border-black/10 p-2.5 text-sm">
                <p className="font-medium">
                  {d.label} · {versionLabel(d.tracks[0].version)} ×{d.tracks.length}
                </p>
                <ul className="mt-1 text-xs text-muted">
                  {d.tracks.map((t) => (
                    <li key={t.id} className="truncate">
                      {t.filePath ?? `${t.artist} – ${t.title}`}
                    </li>
                  ))}
                </ul>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void act({ op: "correction.add", correction: { kind: "not_duplicate", fingerprint: d.tracks[0].fingerprint, other: d.tracks[1].fingerprint } })}>
                    Not duplicates
                  </Button>
                  {(["Clean Intro", "Clean", "Dirty", "Extended"] as const).map((v) => (
                    <Button key={v} size="sm" variant="text" onClick={() => void act({ op: "correction.add", correction: { kind: "version", fingerprint: d.tracks[1].fingerprint, versionText: v } })}>
                      2nd is {v}
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Import history" className="xl:col-span-2">
        {!data.state.imports.length ? (
          <p className="text-sm text-muted">No imports yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-black/10 text-sm">
            {data.state.imports.slice(0, 10).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <b>{i.label}</b> · {i.count.toLocaleString()} tracks · {fmt(i.at)} {i.id === data.state.current[i.kind] ? <span className="text-status-approved">· current</span> : null}
                </span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {i.added ?? 0} new · {i.unchanged ?? 0} same · {i.removed ?? 0} gone <SourceBadge kind={i.origin === "fixture" ? "fixture" : "manual"} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

export function ChartsIntake({ data, result, act }: { data: RadarData; result: RadarResult; act: Act }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const chartIn = useRef<HTMLInputElement>(null);
  const reqIn = useRef<HTMLInputElement>(null);
  const crate = data.crateRequests.length;
  const imported = data.state.requests.filter((r) => r.origin === "manual").length;
  const run = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const sampleChartCsv = () => toCsv([["Source", "Chart", "Date", "Territory", "Rank", "Artist", "Title"], ...sampleCharts(new Date().toISOString()).map((r) => [r.source, r.chart, r.date, r.territory, r.rank, r.artist, r.title])]);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <SectionCard title="Chart snapshots" description="Import a chart CSV: Source, Date, Territory, Rank, Artist, Title (Chart name optional). Each date is kept, so movement builds up week to week." data-tour="radar-chart-import">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => chartIn.current?.click()}>
            <FileUp size={15} aria-hidden /> Import chart snapshot
          </Button>
          <input ref={chartIn} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" data-testid="chart-csv-input" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void run(async () => {
                const { rows, problems } = parseChartCsv(await f.text());
                if (!rows.length) throw new Error(problems[0]?.message ?? "No chart rows in that file.");
                const r = await act<{ snapshots: { source: string; chart: string; date: string; entries: number }[] }>({ op: "charts.import", rows });
                return `Saved ${r.snapshots.map((s) => `${s.source} ${s.chart} ${s.date} (${s.entries} songs)`).join(", ")}.${problems.length ? ` ${problems.length} rows skipped.` : ""}`;
              });
          }} />
          <Button variant="text" onClick={() => download("drive-radar-chart-sample.csv", sampleChartCsv())}>
            <Download size={15} aria-hidden /> Sample chart CSV
          </Button>
        </div>
        {result.charts.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Chart for &ldquo;Top 40 I&apos;m Missing&rdquo;:</span>
            <select
              value={result.selectedChart ?? ""}
              onChange={(e) => {
                const [source, chart] = e.target.value.split("::");
                void act({ op: "settings", settings: { chart: { source, chart } } });
              }}
              className="h-9 rounded-[10px] border border-black/15 bg-transparent px-2 text-sm"
              data-testid="chart-select"
            >
              {result.charts
                .filter((c) => c.id.endsWith("::US"))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
            </select>
          </label>
        )}
        <ul className="flex flex-col divide-y divide-black/10 text-sm">
          {result.charts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <b>{c.label}</b> · {c.snapshots} {c.snapshots === 1 ? "snapshot (not enough history for movement yet)" : "snapshots"} · latest {c.latest}
              </span>
              <span className="flex items-center gap-1.5">
                {c.office && <span className="rounded-full border border-gold/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-gold">Office</span>}
                <SourceBadge kind={c.origin === "fixture" ? "fixture" : c.origin === "live" ? "live" : "manual"} />
              </span>
            </li>
          ))}
          {!result.charts.length && <li className="py-2 text-muted">No chart data yet.</li>}
        </ul>
        {data.snapshots.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted">Every snapshot ({data.snapshots.length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {[...data.snapshots].sort((a, b) => b.date.localeCompare(a.date)).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span>
                    {s.source} {s.chart} · {s.territory} · {s.date} · {s.entries.length} songs · imported {fmt(s.importedAt)} {s.office && <span className="rounded-full border border-gold/40 px-1.5 text-[10px] font-semibold text-gold">Office</span>}
                  </span>
                  {!s.office && (
                    <Button size="sm" variant="icon" aria-label={`Delete ${s.source} ${s.date}`} onClick={() => void act({ op: "charts.delete", id: s.id })}>
                      <Trash2 size={14} aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </SectionCard>

      <SectionCard title="Requests at your events" description="Counts only: song, artist, date and how many requests. No student names or contact details." data-tour="radar-requests">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <b>Crate Request</b> (your own events, last 60 days): {crate ? `${crate} song-event counts` : "no requests yet"} <SourceBadge kind="live" />
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <b>Imported export</b>: {imported ? `${imported} rows` : "none"} <SourceBadge kind="manual" />
          {data.state.requests.some((r) => r.origin === "fixture") && (
            <>
              · sample rows <SourceBadge kind="fixture" />
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => reqIn.current?.click()}>
            <FileUp size={15} aria-hidden /> Import request export
          </Button>
          <input ref={reqIn} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" data-testid="request-csv-input" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void run(async () => {
                const { rows, problems } = parseRequestCsv(await f.text());
                if (!rows.length) throw new Error(problems[0]?.message ?? "No request rows in that file.");
                const r = await act<{ imported: number }>({ op: "requests.import", rows });
                return `Imported ${r.imported} request rows.`;
              });
          }} />
          {imported > 0 && (
            <Button variant="text" onClick={() => void act({ op: "requests.clear" })}>
              Clear imported requests
            </Button>
          )}
          <Button variant="text" onClick={() => download("drive-radar-requests-sample.csv", toCsv([["Song", "Artist", "Date", "Count", "Event Type"], ...sampleRequests(new Date().toISOString()).map((r) => [r.title, r.artist, r.date, r.count, r.eventType])]))}>
            <Download size={15} aria-hidden /> Sample request CSV
          </Button>
        </div>
      </SectionCard>

      {msg && (
        <p className={cn("rounded-[10px] border px-3 py-2 text-sm xl:col-span-2", msg.ok ? "border-black/10" : "border-status-declined/40 bg-status-declined/10")} role={msg.ok ? "status" : "alert"} data-testid="charts-message">
          {msg.text}
        </p>
      )}
    </div>
  );
}

export function ScoringPanel({ data, act, isStaff = false }: { data: RadarData; act: Act; isStaff?: boolean }) {
  const [w, setW] = useState<Weights>(data.state.settings.weights);
  const [rising, setRising] = useState(data.state.settings.risingMin);
  const [saved, setSaved] = useState<string | null>(null);
  const locked = !!data.org?.lockScoring && !isStaff;
  return (
    <SectionCard title="Scoring" description="How This Week's Downloads is ranked. Each signal's points are multiplied by its weight (0 turns it off). Every row shows the points behind its score." data-tour="radar-scoring">
      <p className="rounded-[10px] border border-black/10 px-3 py-2 text-sm" role="status">
        {data.org?.lockScoring
          ? isStaff
            ? "The office has locked scoring for DJs (App settings). As an admin you can still save a DJ's own weights, but they'll use the office scoring while it's locked."
            : "The office sets the scoring for everyone. Ask an admin to change it."
          : data.state.settings.customized
            ? "Using this DJ's own scoring."
            : "Using the office default scoring. Save to use your own."}
      </p>
      <ul className="flex flex-col gap-4">
        {(Object.keys(WEIGHT_INFO) as (keyof Weights)[]).map((k) => (
          <li key={k} className="grid gap-1 sm:grid-cols-[200px_minmax(0,1fr)_56px] sm:items-center sm:gap-4">
            <label htmlFor={`w-${k}`} className="text-sm font-medium">
              {WEIGHT_INFO[k].label}
            </label>
            <div>
              <input id={`w-${k}`} type="range" min={0} max={5} step={0.5} disabled={locked} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} className="w-full accent-[var(--gold)]" />
              <p className="text-xs text-muted">{WEIGHT_INFO[k].explain}</p>
            </div>
            <span className="text-sm tabular-nums">×{w[k]}</span>
          </li>
        ))}
        <li className="grid gap-1 sm:grid-cols-[200px_minmax(0,1fr)_56px] sm:items-center sm:gap-4">
          <label htmlFor="rising" className="text-sm font-medium">
            Counts as rising
          </label>
          <div>
            <input id="rising" type="range" min={1} max={30} disabled={locked} value={rising} onChange={(e) => setRising(Number(e.target.value))} className="w-full accent-[var(--gold)]" />
            <p className="text-xs text-muted">Spots gained in about a week for &ldquo;Rising tracks&rdquo; and Gaining Motion (also: up 2+ weeks in a row, on 2+ charts, or growing requests).</p>
          </div>
          <span className="text-sm tabular-nums">{rising}+</span>
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={locked} onClick={() => void act({ op: "settings", settings: { weights: w, risingMin: rising } }).then(() => setSaved("Saved.")).catch((e) => setSaved(e instanceof Error ? e.message : String(e)))}>
          Save scoring
        </Button>
        <Button
          variant="secondary"
          disabled={locked}
          onClick={() =>
            void act({ op: "settings.reset" }).then(() => {
              setW(data.org?.defaultWeights ?? DEFAULT_WEIGHTS);
              setRising(data.org?.defaultRisingMin ?? 5);
              setSaved("Back to the office defaults.");
            })
          }
        >
          Use office defaults
        </Button>
        {saved && (
          <span className="self-center text-xs text-muted" role="status">
            {saved}
          </span>
        )}
      </div>
    </SectionCard>
  );
}
