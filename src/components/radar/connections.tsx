"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/layout/grid";
import { cn } from "@/lib/utils";
import type { RadarResult } from "@/lib/radar/engine";
import { POOL_PRESETS, type PresetId, type RadarData, type SharedSource } from "@/lib/radar/state";
import { LibraryIntake } from "./intake";

type Act = <T = Record<string, unknown>>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>;

/**
 * My Connections (inside Drive Radar): the DJ's own pools in their search
 * order, plus their library import and local drive setup. Everything here is
 * saved per DJ; the shared chart feeds live in Admin → Integrations.
 */
export function MyConnections({ data, result, act, isStaff }: { data: RadarData; result: RadarResult; act: Act; isStaff: boolean }) {
  const pools = data.state.pools;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [other, setOther] = useState({ name: "", home: "" });
  const [showOther, setShowOther] = useState(false);
  const run = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const move = (i: number, d: -1 | 1) => {
    const ids = pools.map((p) => p.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(async () => (await act({ op: "pools.order", ids }), `${pools[ids.indexOf(pools[i].id) === 0 ? i : j]?.name ?? "Pool"} moved.`));
  };
  const missingPresets = (Object.keys(POOL_PRESETS) as PresetId[]).filter((k) => !pools.some((p) => p.id === k));

  return (
    <div className="flex flex-col gap-5" data-tour="radar-connections">
      <SectionCard title="My pools" description="Your record pools, in the order Drive Radar searches them. The first is your preferred pool: track rows and your download queue open it first. You sign in on the pool's own site; Drive Radar never stores pool logins." data-tour="radar-pools">
        {!pools.length ? (
          <p className="text-sm text-muted">No pools yet. Add the pools you use.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-black/10 rounded-[12px] border border-black/10">
            {pools.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid={`pool-${p.id}`}>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold/15 text-xs font-bold text-gold">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {p.name} {i === 0 && <span className="ml-1 rounded-full border border-gold/40 px-2 text-[10px] font-semibold text-gold">Preferred</span>}
                  </p>
                  <p className="truncate text-xs text-muted">{p.hosts[0]}</p>
                </div>
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", p.status === "connected" ? "border-status-approved/45 text-status-approved" : "border-black/20 text-muted")} title={p.status === "connected" ? "An account authorization succeeded" : "Drive Radar opens the pool's site; you sign in there"}>
                  {p.status === "connected" ? "Connected" : "Added"}
                </span>
                <a href={p.home} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-black/15 px-3 text-xs font-semibold hover:border-gold">
                  <ExternalLink size={13} aria-hidden /> Open {p.name}
                </a>
                <Button size="sm" variant="icon" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={15} aria-hidden />
                </Button>
                <Button size="sm" variant="icon" aria-label={`Move ${p.name} down`} disabled={i === pools.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown size={15} aria-hidden />
                </Button>
                <Button size="sm" variant="icon" aria-label={`Remove ${p.name}`} onClick={() => void run(async () => (await act({ op: "pools.remove", id: p.id }), `${p.name} removed. Its saved results stay if you add it back.`))}>
                  <Trash2 size={15} aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-2">
          {missingPresets.map((k) => (
            <Button key={k} variant="secondary" onClick={() => void run(async () => (await act({ op: "pools.add", kind: k }), `${POOL_PRESETS[k].name} added.`))}>
              <Plus size={15} aria-hidden /> Add {POOL_PRESETS[k].name}
            </Button>
          ))}
          <Button variant="text" onClick={() => setShowOther((v) => !v)} aria-expanded={showOther}>
            <Plus size={15} aria-hidden /> Another pool
          </Button>
        </div>
        {showOther && (
          <form
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await act({ op: "pools.add", kind: "custom", name: other.name, home: other.home });
                setOther({ name: "", home: "" });
                setShowOther(false);
                return `${other.name} added.`;
              });
            }}
          >
            <input value={other.name} onChange={(e) => setOther({ ...other, name: e.target.value })} placeholder="Pool name (e.g. BPM Supreme)" aria-label="Pool name" required className="h-9 rounded-[10px] border border-black/15 bg-transparent px-3 text-sm focus:border-gold focus:outline-none" />
            <input value={other.home} onChange={(e) => setOther({ ...other, home: e.target.value })} placeholder="Website (https://…)" aria-label="Pool website" inputMode="url" required className="h-9 rounded-[10px] border border-black/15 bg-transparent px-3 text-sm focus:border-gold focus:outline-none" />
            <Button variant="primary" type="submit">
              Add pool
            </Button>
          </form>
        )}
        {msg && (
          <p className={cn("rounded-[10px] border px-3 py-2 text-sm", msg.ok ? "border-black/10" : "border-status-declined/40 bg-status-declined/10")} role={msg.ok ? "status" : "alert"} data-testid="pools-message">
            {msg.text}
          </p>
        )}
        <p className="text-xs text-muted">&ldquo;Added&rdquo; means Drive Radar opens the pool&apos;s site with your search ready to paste. &ldquo;Connected&rdquo; would appear only after a supported account sign-in succeeds; Heavy Hits and ZIPDJ don&apos;t offer one yet.</p>
      </SectionCard>

      <SharedSources sources={data.shared ?? []} isStaff={isStaff} />

      <LibraryIntake data={data} result={result} act={act} />
    </div>
  );
}

const SHARED_CLS: Record<SharedSource["status"], string> = {
  live: "border-status-approved/45 text-status-approved",
  connected: "border-status-approved/45 text-status-approved",
  needs_setup: "border-status-pending/50 text-status-pending",
  error: "border-status-declined/45 text-status-declined",
  off: "border-black/20 text-muted"
};
const SHARED_LABEL: Record<SharedSource["status"], string> = { live: "Live", connected: "Connected", needs_setup: "Needs setup", error: "Error", off: "Off" };

/** Shared feeds (set up once by the office), with freshness. Admins get a link to each provider's entry. */
export function SharedSources({ sources, isStaff, compact = false }: { sources: SharedSource[]; isStaff: boolean; compact?: boolean }) {
  if (!sources.length) return null;
  const body = (
    <ul className={cn("flex flex-col gap-1.5 text-sm", compact && "flex-row flex-wrap gap-x-4")} data-testid="shared-sources">
      {sources.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]", SHARED_CLS[s.status])}>{SHARED_LABEL[s.status]}</span>
          <b className="font-medium">{s.name}</b>
          <span className="text-muted">{s.detail}</span>
          {isStaff && (
            <a href={s.href} className="text-xs text-gold underline-offset-2 hover:underline">
              Manage in Integrations
            </a>
          )}
        </li>
      ))}
    </ul>
  );
  if (compact) return <div className="rounded-[12px] border border-black/10 px-3 py-2" data-tour="radar-shared">{body}</div>;
  return (
    <SectionCard title="Shared sources" description={isStaff ? "Set up once for everyone in Admin → Settings → Integrations." : "Set up by the office for everyone. Ask an admin if one needs setup."} data-tour="radar-shared">
      {body}
    </SectionCard>
  );
}
