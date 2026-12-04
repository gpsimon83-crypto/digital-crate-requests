"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Compass, Eye, Send, Square } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { startTour } from "@/components/admin/guided-tour";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string; status: "new" | "started" | "done" };
type Row = {
  id: string;
  title: string;
  summary: string;
  added: string;
  send: { audience: "all" | "some"; dj_ids: string[]; sent_at: string; active: boolean } | null;
  people: Person[];
};
type Dj = { id: string; name: string; hasLogin: boolean };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/**
 * Admin → DJ Walkthroughs: which walkthroughs DJs get, and who has finished.
 * Sending one gives the chosen DJs a bell notification and a card in their
 * portal until they finish it. The walkthroughs themselves are added with
 * each new DJ feature (src/lib/dj-walkthroughs.ts).
 */
export default function AdminWalkthroughsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [djs, setDjs] = useState<Dj[]>([]);
  const [ready, setReady] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null); // send panel
  const [who, setWho] = useState<"all" | "some">("all");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/walkthroughs", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't load walkthroughs");
      setRows(j.walkthroughs);
      setDjs(j.djs);
      setReady(j.ready);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once on open
    void load();
  }, [load]);

  function openSend(r: Row) {
    setOpen(r.id);
    setNotice(null);
    setError(null);
    if (r.send?.active && r.send.audience === "some") {
      setWho("some");
      setPicked(new Set(r.send.dj_ids));
    } else {
      setWho("all");
      setPicked(new Set());
    }
  }

  async function send(r: Row) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/walkthroughs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tourId: r.id, audience: who, djIds: [...picked] }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't send it");
      setNotice(`Sent "${r.title}" to ${who === "all" ? "all DJs" : `${picked.size} DJ${picked.size === 1 ? "" : "s"}`}. They get a notification, and a card in their portal until they finish it.`);
      setOpen(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function stop(r: Row) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/walkthroughs?tourId=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't stop it");
      setNotice(`Stopped sending "${r.title}". DJs no longer see it.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const withLogin = djs.filter((d) => d.hasLogin);

  return (
    <>
      <PageHeader title="DJ Walkthroughs" subtitle="Choose which walkthroughs your DJs get, and see who has finished them." />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-6">
        {!ready && (
          <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 p-3 text-sm">
            One step first: run <code>supabase/migrations/0072_dj_walkthroughs.sql</code> in Supabase. Until then you can preview walkthroughs but not send them.
          </p>
        )}
        <p className="text-sm text-muted">
          Each new DJ feature comes with a walkthrough and is added here. Press <strong>Send</strong> to give it to all DJs or the ones you pick: they get a notification, a card in their portal until they finish it, and it stays on their Walkthroughs page to replay. <strong>Preview</strong> runs it for you without counting it (DJ pages look their most like a DJ&apos;s in DJ View, or with View as on a DJ&apos;s page).
        </p>
        {notice && <p className="rounded-[10px] border border-status-approved/40 bg-status-approved/10 p-3 text-sm" role="status">{notice}</p>}
        {error && <p className="rounded-[10px] border border-status-declined/40 bg-status-declined/10 p-3 text-sm text-status-declined" role="alert">{error}</p>}
        {rows === null && !error && <p className="text-sm text-muted">Loading…</p>}

        <div className="flex flex-col gap-3" data-tour="wt-list">
          {rows?.map((r, i) => {
            const live = !!r.send?.active;
            const done = r.people.filter((p) => p.status === "done").length;
            const started = r.people.filter((p) => p.status === "started").length;
            const total = r.people.length;
            return (
              <GlassCard key={r.id} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Compass size={16} className="text-gold" aria-hidden />
                      <p className="text-sm font-semibold">{r.title}</p>
                      {live ? (
                        <StatusChip tone="approved">{r.send!.audience === "all" ? "Sent to all DJs" : `Sent to ${r.send!.dj_ids.length} DJ${r.send!.dj_ids.length === 1 ? "" : "s"}`}</StatusChip>
                      ) : r.send ? (
                        <StatusChip tone="muted">Stopped</StatusChip>
                      ) : (
                        <StatusChip tone="muted">Not sent</StatusChip>
                      )}
                    </div>
                    {r.summary && <p className="mt-1 text-xs text-muted">{r.summary}</p>}
                    <p className="mt-1 text-[11px] text-muted">
                      Added {r.added ? day(r.added) : "—"}
                      {r.send ? ` · sent ${day(r.send.sent_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2" data-tour={i === 0 ? "wt-actions" : undefined}>
                    <Button variant="secondary" size="sm" onClick={() => startTour(r.id, (href) => router.push(href), { preview: true })}>
                      <Eye size={14} aria-hidden /> Preview
                    </Button>
                    <Button variant="primary" size="sm" disabled={!ready || busy} onClick={() => (open === r.id ? setOpen(null) : openSend(r))} data-tour={i === 0 ? "wt-send" : undefined}>
                      <Send size={14} aria-hidden /> {live ? "Change who gets it" : "Send"}
                    </Button>
                    {live && (
                      <Button variant="text" size="sm" disabled={busy} onClick={() => void stop(r)}>
                        <Square size={13} aria-hidden /> Stop
                      </Button>
                    )}
                  </div>
                </div>

                {live && total > 0 && (
                  <div data-tour={i === 0 ? "wt-progress" : undefined}>
                    <button type="button" onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="flex w-full items-center gap-3 text-left" aria-expanded={expanded === r.id}>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/10">
                        <span className="block h-full rounded-full bg-gold" style={{ width: `${Math.round((done / total) * 100)}%` }} />
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {done} of {total} done{started ? ` · ${started} started` : ""} · {expanded === r.id ? "Hide" : "Who"}
                      </span>
                    </button>
                    {expanded === r.id && (
                      <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {r.people.map((p) => (
                          <li key={p.id} className="flex items-center justify-between gap-2 rounded-[8px] border border-border px-3 py-1.5 text-sm">
                            {p.name}
                            <StatusChip tone={p.status === "done" ? "approved" : p.status === "started" ? "pending" : "muted"}>{p.status === "done" ? "Done" : p.status === "started" ? "Started" : "Not yet"}</StatusChip>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {open === r.id && (
                  <div className="flex flex-col gap-3 rounded-[12px] border border-gold/40 p-3">
                    <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Who gets it">
                      <label className="flex items-center gap-2">
                        <input type="radio" name={`who-${r.id}`} checked={who === "all"} onChange={() => setWho("all")} /> All DJs
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" name={`who-${r.id}`} checked={who === "some"} onChange={() => setWho("some")} /> Only these DJs
                      </label>
                    </div>
                    {who === "some" && (
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
                        {withLogin.map((d) => (
                          <label key={d.id} className={cn("flex items-center gap-2 rounded-[8px] border px-3 py-1.5 text-sm", picked.has(d.id) ? "border-gold" : "border-border")}>
                            <input
                              type="checkbox"
                              checked={picked.has(d.id)}
                              onChange={(e) =>
                                setPicked((s) => {
                                  const n = new Set(s);
                                  if (e.target.checked) n.add(d.id);
                                  else n.delete(d.id);
                                  return n;
                                })
                              }
                            />
                            {d.name}
                          </label>
                        ))}
                        {withLogin.length === 0 && <p className="text-sm text-muted">No DJs have a login yet.</p>}
                      </div>
                    )}
                    <p className="text-xs text-muted">DJs without a login get it once they set one up. Sending again to the same DJs doesn&apos;t restart it for anyone who already finished.</p>
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" disabled={busy || (who === "some" && picked.size === 0)} onClick={() => void send(r)}>
                        {busy ? "Sending…" : who === "all" ? "Send to all DJs" : `Send to ${picked.size} DJ${picked.size === 1 ? "" : "s"}`}
                      </Button>
                      <Button variant="text" size="sm" onClick={() => setOpen(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      </div>
    </>
  );
}
