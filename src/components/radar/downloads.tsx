"use client";

import { useState } from "react";
import { Check, ChevronDown, ClipboardCopy, Eye, EyeOff, ExternalLink, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/radar/client";
import { searchPhrase, type Recommendation, type PoolStatus } from "@/lib/radar/engine";
import { AVAILABILITY_LABEL, poolSearchUrl, type PoolCheck } from "@/lib/radar/state";
import { WANTED_LABEL, type ViewId, type WantedVersion } from "@/lib/radar/versions";

type Act = <T = Record<string, unknown>>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>;

const AVAIL_CLS: Record<PoolStatus["status"], string> = {
  verified: "border-status-approved/40 bg-status-approved/10 text-status-approved",
  alternate: "border-status-pending/45 bg-status-pending/10 text-status-pending",
  needs_check: "border-black/15 text-muted",
  none: "border-status-declined/40 bg-status-declined/10 text-status-declined"
};

export function AvailabilityChip({ a }: { a: PoolStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", AVAIL_CLS[a.status])} title={a.check ? describeCheck(a.check, a.def.name) : "Not checked at this pool yet"}>
      <b className="font-semibold">{a.def.name}</b> · {AVAILABILITY_LABEL[a.status]}
    </span>
  );
}

export function describeCheck(c: PoolCheck, poolName: string): string {
  const when = new Date(c.checkedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const how = c.method === "manual" ? "confirmed by you" : c.method === "fixture" ? "Test Fixture" : "checked by integration";
  if (c.status === "none") return `${poolName}: no ${WANTED_LABEL[c.wanted]} found (searched "${c.searched}") · ${when} · ${how}`;
  if (c.status === "alternate") return `${poolName}: found ${c.foundVersion}, still need ${WANTED_LABEL[c.wanted]} · ${when} · ${how}`;
  return `${poolName}: ${c.foundVersion ?? WANTED_LABEL[c.wanted]} verified · ${when} · ${how}`;
}

const STATUS_PILL: Record<Recommendation["status"], [string, string]> = {
  missing: ["Not on your drive", "border-status-declined/40 text-status-declined"],
  better_edit: ["Need a better edit", "border-status-pending/45 text-status-pending"],
  satisfied: ["You have it", "border-status-approved/40 text-status-approved"]
};

export function RecommendationList({ rows, view, act, queued }: { rows: Recommendation[]; view: ViewId; act: Act; queued: Set<string> }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length) return <p className="rounded-[12px] border border-dashed border-black/15 p-6 text-center text-sm text-muted">Nothing here with these filters. Try another queue, or import a chart snapshot.</p>;
  return (
    <div className="overflow-hidden rounded-[14px] border border-black/10" data-tour="radar-rows">
      <div className="hidden grid-cols-[minmax(0,2.2fr)_88px_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_40px] gap-3 border-b border-black/10 bg-black/[0.03] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted lg:grid">
        <span>Song</span>
        <span>Chart</span>
        <span>Why</span>
        <span>You own</span>
        <span>You need</span>
        <span>Where to get it</span>
        <span className="sr-only">Details</span>
      </div>
      <ul className="divide-y divide-black/10">
        {rows.map((r) => (
          <Row key={r.songKey} r={r} view={view} act={act} open={open === r.songKey} toggle={() => setOpen(open === r.songKey ? null : r.songKey)} queued={queued} />
        ))}
      </ul>
    </div>
  );
}

function Row({ r, view, act, open, toggle, queued }: { r: Recommendation; view: ViewId; act: Act; open: boolean; toggle: () => void; queued: Set<string> }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pill, pillCls] = STATUS_PILL[r.status];
  const isQueued = r.need ? queued.has(`${r.songKey}|${r.need}`) : false;
  const addToQueue = async (wanted: WantedVersion) => {
    try {
      await act({ op: "queue.add", artist: r.artist, title: r.title, wanted, view });
      setMsg(`${WANTED_LABEL[wanted]} added to your download queue.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <li className="bg-background/40" data-testid={`radar-row-${r.title}`}>
      <div className="grid gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,2.2fr)_88px_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_40px] lg:items-center">
        <div className="min-w-0">
          <p className="truncate font-semibold">{r.title}</p>
          <p className="truncate text-sm text-muted">{r.artist}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className={cn("rounded-full border px-2 text-[10px] font-semibold", pillCls)}>{pill}</span>
            {r.flags.watch && <span className="rounded-full border border-gold/40 px-2 text-[10px] font-semibold text-gold">Watching</span>}
            {r.uncertain.length > 0 && <span className="rounded-full border border-status-pending/45 px-2 text-[10px] font-semibold text-status-pending">Possible match to review</span>}
          </div>
        </div>
        <div className="text-sm">
          <span className="lg:hidden text-muted">Chart: </span>
          <b className="tabular-nums">{r.chartRank ? `#${r.chartRank}` : "—"}</b>
          <span className={cn("ml-1.5 text-xs lg:ml-0 lg:block", r.movement.startsWith("▲") ? "text-status-approved" : r.movement.startsWith("▼") ? "text-status-declined" : "text-muted")}>{r.movement}</span>
        </div>
        <ul className="min-w-0 text-sm">
          {r.reasons.slice(0, 3).map((x) => (
            <li key={x} className="leading-snug">
              {x}
            </li>
          ))}
        </ul>
        <div className="min-w-0 text-sm">
          <span className="lg:hidden text-muted">You own: </span>
          {r.owned.length ? [...new Set(r.owned.map((o) => o.version))].join(", ") : <span className="text-muted">Nothing yet</span>}
        </div>
        <div className="min-w-0 text-sm">
          <span className="lg:hidden text-muted">You need: </span>
          <b>{r.need ? WANTED_LABEL[r.need] : "—"}</b>
          {r.needAlso.length > 0 && <span className="block text-xs text-muted">or {r.needAlso.map((x) => WANTED_LABEL[x]).join(", ")}</span>}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1">
          {r.availability.length ? r.availability.map((a) => <AvailabilityChip key={a.pool} a={a} />) : <span className="text-xs text-muted">Add a pool in My Connections</span>}
        </div>
        <button type="button" onClick={toggle} aria-expanded={open} aria-label={`Details for ${r.title}`} className="justify-self-start rounded-full p-2 text-muted hover:bg-black/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:justify-self-end">
          <ChevronDown size={18} className={cn("transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        {r.need && (
          <Button size="sm" variant={isQueued ? "secondary" : "primary"} disabled={isQueued} onClick={() => void addToQueue(r.need!)}>
            {isQueued ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />} {isQueued ? "In queue" : `Queue ${WANTED_LABEL[r.need]}`}
          </Button>
        )}
        {r.needAlso
          .filter((x) => !queued.has(`${r.songKey}|${x}`))
          .slice(0, 2)
          .map((x) => (
            <Button key={x} size="sm" variant="secondary" onClick={() => void addToQueue(x)}>
              <Plus size={14} aria-hidden /> Also queue {WANTED_LABEL[x]}
            </Button>
          ))}
        <PreferredPoolButton r={r} onCopied={setMsg} />
        <Button size="sm" variant="text" onClick={() => void act({ op: "watch.toggle", artist: r.artist, title: r.title })}>
          {r.flags.watch ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} {r.flags.watch ? "Stop watching" : "Watch"}
        </Button>
        {msg && (
          <span className="text-xs text-muted" role="status">
            {msg}
          </span>
        )}
      </div>
      {open && <RowDetails r={r} act={act} />}
    </li>
  );
}

function RowDetails({ r, act }: { r: Recommendation; act: Act }) {
  return (
    <div className="grid gap-4 border-t border-black/10 bg-black/[0.02] px-4 py-4 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Availability</h4>
        {!r.need ? <p className="text-sm text-muted">You have the version this view needs.</p> : r.availability.length ? r.availability.map((a) => <PoolPanel key={a.pool} a={a} r={r} wanted={r.need!} act={act} />) : <p className="text-sm text-muted">No pools yet. Add Heavy Hits, ZIPDJ or another pool in My Connections.</p>}
      </div>
      <div className="flex flex-col gap-4">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Why it scored {r.score}</h4>
          {r.signals.length ? (
            <ul className="mt-1.5 flex flex-col gap-1 text-sm">
              {r.signals.map((s) => (
                <li key={s.key} className="flex justify-between gap-3">
                  <span>
                    <b className="font-medium">{s.label}:</b> {s.detail}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">+{s.weighted}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">No signals yet.</p>
          )}
        </div>
        {r.standing && r.standing.history.length > 1 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Chart history · {r.chartName}</h4>
            <p className="mt-1 text-sm tabular-nums">{r.standing.history.map((h) => `${new Date(h.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${h.rank ? "#" + h.rank : "—"}`).join("  →  ")}</p>
          </div>
        )}
        {r.requests && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Requests at your events</h4>
            <p className="mt-1 text-sm">
              {r.requests.last30} in the last 30 days ({r.requests.prior30} the 30 before) · {r.requests.events} events{r.requests.schoolEvents ? `, ${r.requests.schoolEvents} school` : ""}
            </p>
          </div>
        )}
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">On your drive</h4>
          {r.owned.length ? (
            <ul className="mt-1 flex flex-col gap-0.5 text-sm">
              {r.owned.map((o) => (
                <li key={o.trackId} className="truncate">
                  <b className="font-medium">{o.version}</b> <span className="text-muted">· {o.path ?? "from your CSV"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">No copy found.</p>
          )}
          {r.uncertain.map((u) => (
            <div key={u.trackId} className="mt-2 rounded-[10px] border border-status-pending/40 bg-status-pending/5 p-2.5 text-sm" data-tour="radar-review">
              <p>
                Is <b>{u.label}</b> this song? <span className="text-muted">({u.note})</span>
              </p>
              <div className="mt-1.5 flex gap-2">
                <Button size="sm" variant="primary" onClick={() => void act({ op: "correction.add", correction: { kind: "link", fingerprint: u.fingerprint, songKey: r.songKey } })}>
                  <Check size={14} aria-hidden /> Same song
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void act({ op: "correction.add", correction: { kind: "not_same", fingerprint: u.fingerprint, songKey: r.songKey } })}>
                  <X size={14} aria-hidden /> Different song
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One pool: open the verified page, or open the pool with the exact search ready to copy; then record what you found. */
export function PoolPanel({ a, r, wanted, act }: { a: PoolStatus; r: { artist: string; title: string }; wanted: WantedVersion; act: Act }) {
  const pool = a.def;
  const phrase = searchPhrase(r.artist, r.title, wanted);
  const [mode, setMode] = useState<"verified" | "alternate" | "none" | null>(null);
  const [url, setUrl] = useState("");
  const [found, setFound] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const link = a.check?.url ?? null;
  const save = async () => {
    try {
      await act({ op: "pool.check", pool: a.pool, wanted, status: mode, url: url.trim() || null, foundVersion: found.trim() || null, artist: r.artist, title: r.title, searched: phrase });
      setMode(null);
      setUrl("");
      setFound("");
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="rounded-[12px] border border-black/10 p-3" data-tour="radar-pool-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AvailabilityChip a={a} />
        <span className="text-[11px] text-muted">{a.check ? describeCheck(a.check, pool.name).split(" · ").slice(1).join(" · ") : pool.status === "connected" ? "Connected" : "Added · you sign in on the pool's site"}</span>
      </div>
      {a.check?.status === "alternate" && (
        <p className="mt-1.5 text-sm">
          Found <b>{a.check.foundVersion}</b>; you still need <b>{WANTED_LABEL[wanted]}</b>.
        </p>
      )}
      {a.check?.status === "none" && <p className="mt-1.5 text-sm text-muted">Searched &ldquo;{a.check.searched}&rdquo; for {WANTED_LABEL[a.check.wanted]}: no match.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {link && (a.check?.status === "verified" || a.check?.status === "alternate") ? (
          <a href={link} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-gold px-3 text-xs font-semibold text-[#1A140A] hover:brightness-105">
            <ExternalLink size={14} aria-hidden /> Open in {pool.name}
          </a>
        ) : (
          <a
            href={pool.home}
            target="_blank"
            rel="noreferrer noopener"
            onClick={() => void copyText(phrase).then((ok) => setMsg(ok ? `Copied "${phrase}". Paste it into ${pool.name}'s search.` : null))}
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-black/15 px-3 text-xs font-semibold hover:border-gold"
          >
            <Search size={14} aria-hidden /> Open {pool.name} + copy search
          </a>
        )}
        <Button size="sm" variant="text" onClick={() => void copyText(phrase).then((ok) => setMsg(ok ? `Copied "${phrase}"` : "Couldn't copy"))}>
          <ClipboardCopy size={14} aria-hidden /> {phrase}
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted">Record what you found:</span>
        {(["verified", "alternate", "none"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(mode === m ? null : m)} aria-pressed={mode === m} className={cn("rounded-full border px-2.5 py-1", mode === m ? "border-gold bg-gold/10 font-semibold" : "border-black/15 hover:border-gold")}>
            {m === "verified" ? "Exact edit is there" : m === "alternate" ? "Only another edit" : "No match"}
          </button>
        ))}
      </div>
      {mode && (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {mode !== "none" && (
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`Track page link from ${pool.hosts[0]} (optional)`} inputMode="url" className="h-9 rounded-[10px] border border-black/15 bg-transparent px-3 text-sm focus:border-gold focus:outline-none" aria-label="Track link" />
          )}
          {mode === "alternate" && <input value={found} onChange={(e) => setFound(e.target.value)} placeholder="Version you found (e.g. Dirty Intro)" className="h-9 rounded-[10px] border border-black/15 bg-transparent px-3 text-sm focus:border-gold focus:outline-none" aria-label="Version found" required />}
          {mode === "none" && <p className="text-xs text-muted">Saves that {pool.name} had no {WANTED_LABEL[wanted]} for &ldquo;{phrase}&rdquo;, with today&apos;s date.</p>}
          <div>
            <Button size="sm" variant="primary" type="submit">
              Save result
            </Button>
          </div>
        </form>
      )}
      {msg && (
        <p className="mt-1.5 text-xs text-muted" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

/**
 * The main pool action for a song (track rows and the download queue): a recorded
 * track page if there is one, otherwise the DJ's preferred pool, landing on its
 * search results when the pool's search link is set (else its home page, with
 * the search copied).
 */
export function PoolOpenButton({ availability, searchPhrase, title, onCopied }: { availability: PoolStatus[]; searchPhrase: string; title: string; onCopied: (m: string | null) => void }) {
  if (!availability.length) return null;
  const linked = availability.find((a) => a.status === "verified" && a.check?.url) ?? availability.find((a) => a.status === "alternate" && a.check?.url) ?? null;
  const target = linked ?? availability[0];
  const search = poolSearchUrl(target.def, searchPhrase);
  const url = linked?.check?.url ?? search.url;
  const label = linked ? `Open in ${target.def.name}` : `Search ${target.def.name}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      data-testid={`open-pool-${title}`}
      data-pool={target.pool}
      data-tour="radar-open-pool"
      title={linked ? `Opens the ${linked.status === "verified" ? "track" : "alternate version"} page you recorded` : search.direct ? `Opens ${target.def.name}'s results for "${searchPhrase}"` : `Opens ${target.def.name} and copies "${searchPhrase}". Set its search link in My Connections to land on the results.`}
      onClick={() => {
        void copyText(searchPhrase).then((ok) => onCopied(ok && !linked ? (search.direct ? `Opened ${target.def.name} results for "${searchPhrase}".` : `Copied "${searchPhrase}". Paste it into ${target.def.name}'s search.`) : null));
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-black/15 px-3 text-xs font-semibold hover:border-gold"
    >
      {linked ? <ExternalLink size={14} aria-hidden /> : <Search size={14} aria-hidden />} {label}
    </a>
  );
}

/** The track row's pool action, shown while the row still needs a version. */
export function PreferredPoolButton({ r, onCopied }: { r: Recommendation; onCopied: (m: string | null) => void }) {
  if (!r.need) return null;
  return <PoolOpenButton availability={r.availability} searchPhrase={r.searchPhrase} title={r.title} onCopied={onCopied} />;
}
