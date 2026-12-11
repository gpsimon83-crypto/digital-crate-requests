"use client";

import { useMemo, useState } from "react";
import { Download, FlaskConical, Loader2, Radar } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricRow, MetricTile, PageShell } from "@/components/layout/grid";
import { Button } from "@/components/ui/button";
import { useRadar } from "@/lib/radar/client";
import { buildRadar, filterRows, FILTER_LABEL, QUEUE_LABEL, type Filter, type QueueId } from "@/lib/radar/engine";
import { toCsv } from "@/lib/radar/csv";
import { VIEWS, WANTED_LABEL, type ViewId } from "@/lib/radar/versions";
import { AVAILABILITY_LABEL } from "@/lib/radar/state";
import { RecommendationList } from "@/components/radar/downloads";
import { DownloadQueue } from "@/components/radar/queue";
import { ChartsIntake, ScoringPanel, SourceBadge } from "@/components/radar/intake";
import { OfficeSettings } from "@/components/radar/office";
import { MyConnections, SharedSources } from "@/components/radar/connections";

type Tab = "downloads" | "queue" | "connections" | "charts" | "scoring" | "office";
const TABS: { id: Tab; label: string }[] = [
  { id: "downloads", label: "This Week's Downloads" },
  { id: "queue", label: "Download queue" },
  { id: "connections", label: "My Connections" },
  { id: "charts", label: "Charts & requests" },
  { id: "scoring", label: "Scoring" },
  { id: "office", label: "App settings" }
];

/**
 * DJ Drive Radar: what to download this week, for a DJ's own drive. A DJ sees
 * their own; admins (mode "admin") pick any DJ and get App settings for the
 * office. Reads library metadata (CSV or a read-only drive scan), chart
 * snapshots and Crate Request counts; changes nothing on the drive.
 */
export function RadarApp({ mode = "dj" }: { mode?: "dj" | "admin" }) {
  const [pickedDj, setPickedDj] = useState<string | null>(null);
  const { data, dj, error, act, busy } = useRadar(pickedDj);
  const isStaff = !!dj?.isStaff;
  const [tab, setTab] = useState<Tab>("downloads");
  const [view, setView] = useState<ViewId>("school");
  const [queue, setQueue] = useState<QueueId | "all">("all");
  const [filters, setFilters] = useState<Filter[]>([]);
  const [showOwned, setShowOwned] = useState(false);
  const [sampleMsg, setSampleMsg] = useState<string | null>(null);
  // Recompute when the data changes; "now" is fixed per load so the list doesn't shift while reading.
  const now = useMemo(() => (data ? new Date().toISOString() : ""), [data]);
  const result = useMemo(() => (data ? buildRadar(data, view, now) : null), [data, view, now]);
  const rows = useMemo(() => (result ? filterRows(result.rows, { queue, filters, showOwned }) : []), [result, queue, filters, showOwned]);
  const counts = useMemo(() => {
    const c: Record<QueueId | "all", number> = { all: 0, top40: 0, motion: 0, better: 0 };
    for (const r of result ? filterRows(result.rows, { filters, showOwned }) : []) {
      c.all++;
      for (const q of r.queues) c[q]++;
    }
    return c;
  }, [result, filters, showOwned]);
  const queued = useMemo(() => new Set((data?.state.queue ?? []).filter((q) => q.state === "queued" || q.state === "downloaded").map((q) => `${q.songKey}|${q.wanted}`)), [data]);
  const openQueue = result ? result.queue.filter((q) => !q.found && (q.state === "queued" || q.state === "downloaded")).length : 0;
  const lastScan = data?.state.imports.find((i) => i.id === data.state.current.scan) ?? null;

  const exportList = () => {
    if (!result) return;
    const csv = toCsv([
      ["Artist", "Title", "Chart rank", "Movement", "Why", "You own", "You need", ...data!.state.pools.map((p) => p.name), "Search phrase"],
      ...rows.map((r) => [r.artist, r.title, r.chartRank, r.movement, r.reasons.join("; "), [...new Set(r.owned.map((o) => o.version))].join(", ") || "Nothing", r.need ? WANTED_LABEL[r.need] : "", ...r.availability.map((a) => AVAILABILITY_LABEL[a.status] + (a.check?.foundVersion && a.status === "alternate" ? ` (${a.check.foundVersion})` : "")), r.searchPhrase])
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `drive-radar-${view}-${now.slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Radar size={22} className="text-gold" aria-hidden /> DJ Drive Radar
          </span>
        }
        subtitle="What to download this week: chart gaps, rising songs, what your crowds request, and the exact edit you still need."
        breadcrumbs={[{ label: mode === "admin" ? "Admin" : "Home", href: mode === "admin" ? "/admin" : "/dj-dashboard" }, { label: "Drive Radar" }]}
        action={
          isStaff && dj?.djs ? (
            <label className="flex items-center gap-2 text-sm" data-tour="radar-dj-picker">
              <span className="text-muted">DJ</span>
              <select
                value={dj.djId ?? ""}
                onChange={(e) => setPickedDj(e.target.value || null)}
                className="h-9 min-w-[200px] rounded-[10px] border border-black/15 bg-transparent px-2 text-sm"
                aria-label="Whose Drive Radar"
                data-testid="radar-dj-picker"
              >
                {!dj.djId && <option value="">Pick a DJ…</option>}
                {dj.djs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.id === dj.ownDjId ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
        tabs={
          <div className="flex gap-1 overflow-x-auto [contain:inline-size]" role="tablist" aria-label="Drive Radar sections" data-tour="radar-tabs">
            {TABS.filter((t) => t.id !== "office" || isStaff).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                data-tour={`radar-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={cn("whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors", tab === t.id ? "bg-gold/15 font-semibold text-foreground" : "text-muted hover:text-foreground")}
              >
                {t.label}
                {t.id === "queue" && openQueue > 0 && <span className="ml-1.5 rounded-full bg-gold px-1.5 text-[11px] font-bold text-[#1A140A]">{openQueue}</span>}
              </button>
            ))}
          </div>
        }
      />
      <PageShell>
        {error && (
          <p className="mb-4 rounded-[10px] border border-status-declined/40 bg-status-declined/10 px-3 py-2 text-sm" role="alert">
            {error}
          </p>
        )}
        {!data && !error && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 size={15} className="animate-spin" aria-hidden /> Loading Drive Radar…
          </p>
        )}
        {isStaff && dj?.djId && dj.djId !== dj.ownDjId && (
          <p className="mb-4 rounded-[10px] border border-gold/40 bg-gold/10 px-3 py-2 text-sm" role="status">
            You&apos;re working in <b>{dj.name}</b>&apos;s Drive Radar as an admin. Changes here are saved to their Radar.
          </p>
        )}
        {data && data.notice && data.ready && (
          <p className="mb-4 rounded-[10px] border border-black/10 px-3 py-2 text-sm" role="status">
            {data.notice}
          </p>
        )}
        {data && !data.ready && (
          <p className="mb-4 rounded-[10px] border border-status-pending/45 bg-status-pending/10 px-3 py-2 text-sm" role="alert">
            {data.notice}
          </p>
        )}
        {data && result && (
          <div className="flex flex-col gap-5">
            {(data.state.sample || (!data.tracks.length && !data.snapshots.length)) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-status-pending/45 bg-status-pending/10 px-4 py-3" data-tour="radar-sample">
                <p className="flex items-center gap-2 text-sm">
                  <FlaskConical size={16} aria-hidden />
                  {data.state.sample ? (
                    <span>
                      <b>Sample data is showing</b> (<SourceBadge kind="fixture" />): the charts, requests and pool results are made up for testing.
                    </span>
                  ) : (
                    <span>Nothing imported yet. Import your library and a chart snapshot, or try Drive Radar with labeled sample data first.</span>
                  )}
                </p>
                <div className="flex gap-2">
                  {data.state.sample ? (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act({ op: "sample.clear" })}>
                      Clear sample data
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" disabled={busy} onClick={() => void act({ op: "sample.load" }).catch((e) => setSampleMsg(e instanceof Error ? e.message : String(e)))}>
                      Load sample data
                    </Button>
                  )}
                </div>
                {sampleMsg && <p className="w-full text-xs">{sampleMsg}</p>}
              </div>
            )}

            <MetricRow cols={4}>
              <MetricTile label="Tracks on your drive" value={result.index.tracks.length.toLocaleString()} hint={lastScan ? `Last scan ${new Date(lastScan.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : data.tracks.length ? "From your CSV" : "Import to start"} />
              <MetricTile label="Charts tracked" value={result.charts.length} hint={result.charts[0] ? `Latest ${result.charts.map((c) => c.latest).sort().pop()}` : "Import a snapshot"} />
              <MetricTile label="To download" value={counts.all} hint={VIEWS[view].label} tone="gold" />
              <MetricTile label="In your queue" value={openQueue} hint={result.review.length ? `${result.review.length} matches to review` : "No matches to review"} />
            </MetricRow>

            {tab === "downloads" && (
              <section className="flex flex-col gap-4" aria-label="This Week's Downloads">
                <SharedSources sources={data.shared ?? []} isStaff={isStaff} compact />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex rounded-full border border-black/15 p-1" role="radiogroup" aria-label="View" data-tour="radar-view">
                    {(Object.keys(VIEWS) as ViewId[]).map((v) => (
                      <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={cn("rounded-full px-4 py-1.5 text-sm", view === v ? "bg-gold font-semibold text-[#1A140A]" : "text-muted hover:text-foreground")}>
                        {VIEWS[v].label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted">{view === "school" ? "Wants a Clean Intro first, then a Clean Radio Edit." : "Wants an Intro or Extended edit; Remixes shown as options."}</p>
                  <Button size="sm" variant="secondary" onClick={exportList} disabled={!rows.length}>
                    <Download size={14} aria-hidden /> Export this list
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Queues" data-tour="radar-queues">
                  {(["all", "top40", "motion", "better"] as const).map((q) => (
                    <button key={q} role="tab" aria-selected={queue === q} onClick={() => setQueue(q)} className={cn("rounded-full border px-3 py-1 text-sm", queue === q ? "border-gold bg-gold/10 font-semibold" : "border-black/15 hover:border-gold")}>
                      {q === "all" ? "All" : QUEUE_LABEL[q]} <span className="text-muted">{counts[q]}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5" data-tour="radar-filters">
                  <span className="text-xs text-muted">Filters:</span>
                  {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
                    <button key={f} aria-pressed={filters.includes(f)} onClick={() => setFilters((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))} className={cn("rounded-full border px-2.5 py-0.5 text-xs", filters.includes(f) ? "border-gold bg-gold/10 font-semibold" : "border-black/15 hover:border-gold")}>
                      {FILTER_LABEL[f]}
                    </button>
                  ))}
                  <label className="ml-2 flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={showOwned} onChange={(e) => setShowOwned(e.target.checked)} className="accent-[var(--gold)]" /> Show songs I already have
                  </label>
                </div>
                <RecommendationList rows={rows} view={view} act={act} queued={queued} />
              </section>
            )}
            {tab === "queue" && <DownloadQueue items={result.queue} act={act} pools={data.state.pools} />}
            {tab === "connections" && <MyConnections data={data} result={result} act={act} isStaff={isStaff} />}
            {tab === "charts" && <ChartsIntake data={data} result={result} act={act} />}
            {tab === "scoring" && <ScoringPanel data={data} act={act} isStaff={isStaff} />}
            {tab === "office" && isStaff && <OfficeSettings data={data} act={act} />}
          </div>
        )}
      </PageShell>
    </>
  );
}
