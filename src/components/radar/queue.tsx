"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardCopy, ExternalLink, HardDrive, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/radar/client";
import type { QueueView } from "@/lib/radar/engine";
import { QUEUE_STATE_LABEL, type PoolDef, type QueueState } from "@/lib/radar/state";
import { WANTED_LABEL } from "@/lib/radar/versions";
import { AvailabilityChip, PoolOpenButton } from "./downloads";

type Act = <T = Record<string, unknown>>(b: Record<string, unknown>, o?: { reload?: boolean }) => Promise<T>;

/** Download queue grouped by the DJ's own pools, in their order. Downloads happen on the pools' own sites; this only tracks them. */
export function DownloadQueue({ items, act, pools }: { items: QueueView[]; act: Act; pools: PoolDef[] }) {
  const GROUPS: { id: QueueView["pool"]; title: string; note: string }[] = [
    ...pools.map((p, i) => ({ id: p.id, title: p.name, note: `${i === 0 ? "Your preferred pool · " : ""}Verified or alternate edits found at ${p.name}` })),
    { id: "unchecked", title: pools[0] ? `Needs pool check · search ${pools[0].name} first` : "Needs pool check", note: "Not checked at a pool yet: copy the search and record what you find" },
    { id: "not_found", title: "No match found", note: "None of your pools had the edit when checked" },
    { id: "no_pools", title: "Add a pool", note: "Add Heavy Hits, ZIPDJ or another pool in My Connections to check these" }
  ];
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const open = useMemo(() => items.filter((q) => !q.found && (q.state === "queued" || q.state === "downloaded")), [items]);
  const found = useMemo(() => items.filter((q) => q.found && q.state !== "skip" && q.state !== "watch"), [items]);
  const done = useMemo(() => items.filter((q) => !q.found && !(q.state === "queued" || q.state === "downloaded")), [items]);
  const chosen = items.filter((q) => sel.has(q.id));
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const mark = async (state: QueueState) => {
    if (!chosen.length) return;
    await act({ op: "queue.set", ids: chosen.map((q) => q.id), state });
    setMsg(`${chosen.length} marked ${QUEUE_STATE_LABEL[state]}.`);
    setSel(new Set());
  };
  const links = chosen.map((q) => q.availability.find((a) => a.status === "verified" && a.check?.url)?.check?.url).filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-4" data-tour="radar-queue">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-[12px] border border-black/10 bg-background/95 p-2.5 backdrop-blur">
        <span className="px-1 text-sm font-medium">{chosen.length ? `${chosen.length} selected` : "Select tracks to act on them"}</span>
        <Button size="sm" variant="secondary" disabled={!chosen.length} onClick={() => void copyText(chosen.map((q) => q.searchPhrase).join("\n")).then((ok) => setMsg(ok ? `Copied ${chosen.length} search ${chosen.length === 1 ? "phrase" : "phrases"}.` : "Couldn't copy."))}>
          <ClipboardCopy size={14} aria-hidden /> Copy search terms
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!links.length}
          onClick={() => {
            for (const l of links) window.open(l, "_blank", "noopener,noreferrer");
            setMsg(links.length > 1 ? `Opened ${links.length} confirmed links (allow pop-ups if only one opened).` : "Opened the confirmed link.");
          }}
        >
          <ExternalLink size={14} aria-hidden /> Open confirmed links{links.length ? ` (${links.length})` : ""}
        </Button>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        {(["downloaded", "already_own", "skip", "watch"] as QueueState[]).map((s) => (
          <Button key={s} size="sm" variant={s === "downloaded" ? "primary" : "secondary"} disabled={!chosen.length} onClick={() => void mark(s)}>
            {s === "downloaded" ? "Downloaded" : s === "already_own" ? "Already Own" : s === "skip" ? "Skip" : "Watch"}
          </Button>
        ))}
        <Button size="sm" variant="icon" aria-label="Remove selected from queue" disabled={!chosen.length} onClick={() => void act({ op: "queue.remove", ids: chosen.map((q) => q.id) }).then(() => setSel(new Set()))}>
          <Trash2 size={15} aria-hidden />
        </Button>
        {msg && (
          <span className="text-xs text-muted" role="status">
            {msg}
          </span>
        )}
      </div>

      {!open.length && <p className="rounded-[12px] border border-dashed border-black/15 p-6 text-center text-sm text-muted">Your queue is clear. Queue songs from This Week&apos;s Downloads.</p>}

      {GROUPS.map((g) => {
        const list = open.filter((q) => q.pool === g.id);
        if (!list.length) return null;
        const all = list.every((q) => sel.has(q.id));
        return (
          <section key={g.id} aria-labelledby={`q-${g.id}`} className="rounded-[14px] border border-black/10">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 px-4 py-2.5">
              <div>
                <h3 id={`q-${g.id}`} className="font-semibold">
                  {g.title} <span className="text-sm font-normal text-muted">({list.length})</span>
                </h3>
                <p className="text-xs text-muted">{g.note}</p>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={all} onChange={() => setSel((s) => {
                  const n = new Set(s);
                  for (const q of list) {
                    if (all) n.delete(q.id);
                    else n.add(q.id);
                  }
                  return n;
                })} className="accent-[var(--gold)]" /> Select all
              </label>
            </header>
            <ul className="divide-y divide-black/10">
              {list.map((q) => (
                <QueueRow key={q.id} q={q} checked={sel.has(q.id)} onToggle={() => toggle(q.id)} onCopied={setMsg} />
              ))}
            </ul>
          </section>
        );
      })}

      {found.length > 0 && (
        <section aria-labelledby="q-found" className="rounded-[14px] border border-status-approved/35">
          <header className="border-b border-black/10 px-4 py-2.5">
            <h3 id="q-found" className="font-semibold">
              Found on your drive <span className="text-sm font-normal text-muted">({found.length})</span>
            </h3>
            <p className="text-xs text-muted">Matched to the exact version after your last import or scan</p>
          </header>
          <ul className="divide-y divide-black/10">
            {found.map((q) => (
              <QueueRow key={q.id} q={q} checked={sel.has(q.id)} onToggle={() => toggle(q.id)} onCopied={setMsg} />
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section className="rounded-[14px] border border-black/10">
          <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="flex w-full items-center justify-between px-4 py-2.5 text-left font-semibold">
            Set aside (Already Own, Skip, Watch) <span className="text-sm font-normal text-muted">({done.length}) {showDone ? "Hide" : "Show"}</span>
          </button>
          {showDone && (
            <ul className="divide-y divide-black/10 border-t border-black/10">
              {done.map((q) => (
                <QueueRow key={q.id} q={q} checked={sel.has(q.id)} onToggle={() => toggle(q.id)} onCopied={setMsg} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function QueueRow({ q, checked, onToggle, onCopied }: { q: QueueView; checked: boolean; onToggle: () => void; onCopied: (m: string | null) => void }) {
  return (
    <li className={cn("flex flex-wrap items-start gap-3 px-4 py-2.5", checked && "bg-gold/5")} data-testid={`queue-row-${q.title}-${q.wanted}`}>
      <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Select ${q.title} (${WANTED_LABEL[q.wanted]})`} className="mt-1 accent-[var(--gold)]" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {q.title} <span className="font-normal text-muted">· {q.artist}</span>
        </p>
        <p className="text-sm">
          Need <b>{WANTED_LABEL[q.wanted]}</b> <span className="text-muted">· {QUEUE_STATE_LABEL[q.state]}</span>
        </p>
        {q.found ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-status-approved">
            <CheckCircle2 size={14} aria-hidden /> On your drive: {q.found.version}
            <span className="truncate text-muted">{q.found.path ? `· ${q.found.path}` : ""}</span>
          </p>
        ) : q.state === "downloaded" ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-status-pending">
            <HardDrive size={14} aria-hidden /> Marked downloaded, not on your drive yet. Rescan or reimport once it&apos;s in your library.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {!q.found && q.state !== "downloaded" && <PoolOpenButton availability={q.availability} searchPhrase={q.searchPhrase} title={`${q.title}-${q.wanted}`} onCopied={onCopied} />}
        {q.availability.map((a) => (
          <AvailabilityChip key={a.pool} a={a} />
        ))}
      </div>
    </li>
  );
}
