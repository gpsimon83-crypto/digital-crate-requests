"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { CalendarRange, Lock, LockOpen, Sparkles, Check, X, AlertTriangle, Link2, NotebookPen } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { StatusChip, type StatusTone } from "@/components/ui/status-chip";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/tabs";
import { tagLabel } from "@/lib/schedule/tags";

type Reason = { code: string; text: string };
type Item = {
  shift_key: string; source: "hub" | "residency"; venue_id: string; location_id: string; shift_date: string; starts_at: string | null; ends_at: string | null;
  status: "proposed" | "open" | "already" | "approved"; dj_id: string | null; backup_dj_id: string | null; locked: boolean; availability: string | null;
  reasons: Reason[]; blockers: Reason[];
  info: { venueName?: string; locationName?: string | null; state?: string; currentDjName?: string | null; allDay?: boolean; backupAlsoOn?: string[]; eligible?: number };
};
type Needs = { autoLinked?: { name: string; djName: string }[]; unlinkedAccounts: { wp_user_id: number; name: string }[]; unlinkedDjs: { id: string; name: string }[]; looseMatches: { name: string; date: string }[]; feedProblems: { venue: string; error: string }[]; djsWithoutNotes: number };
type Draft = { generated_at: string; counts: Record<string, number>; needs: Needs | null } | null;
type Dj = { id: string; name: string; linked: boolean };
type Result = { key: string; ok: boolean; message: string };

const TZ = "America/Chicago";
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const nextMonth = () => {
  const [y, m] = thisMonth().split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: TZ }) : "");
const STATUS: Record<Item["status"], { label: string; tone: StatusTone }> = {
  proposed: { label: "Suggested", tone: "pending" },
  open: { label: "Open", tone: "urgent" },
  already: { label: "Already set", tone: "muted" },
  approved: { label: "Confirmed", tone: "approved" }
};

/**
 * Admin → Monthly DJ Schedule (owner only). Drafts a whole month of venue
 * nights from the members-area availability, the shared calendar and the
 * office's notes. Nothing is booked and no DJ hears anything until Approve,
 * which rechecks each night and confirms it through the Availability Hub.
 */
export default function MonthlySchedulePage() {
  return (
    <Suspense fallback={null}>
      <MonthlySchedule />
    </Suspense>
  );
}

function MonthlySchedule() {
  const params = useSearchParams();
  const router = useRouter();
  const month = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? params.get("month")! : nextMonth();
  const tab = (["nights", "links", "notes"] as const).find((t) => t === params.get("tab")) ?? "nights";
  const setTab = (t: "nights" | "links" | "notes") => router.replace(`/admin/schedule/monthly?month=${month}&tab=${t}`);
  const [items, setItems] = useState<Item[] | null>(null);
  const [draft, setDraft] = useState<Draft>(null);
  const [djs, setDjs] = useState<Dj[]>([]);
  const [venues, setVenues] = useState<{ id: string; name: string }[]>([]);
  const [venue, setVenue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Result[] | null>(null);
  const [confirmApprove, setConfirmApprove] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`/api/admin/schedule/monthly?month=${month}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) {
        setSetup(!!j.setup);
        throw new Error(j.error || "Couldn't load the schedule.");
      }
      setItems(j.items);
      setDraft(j.draft);
      setDjs(j.djs);
      setVenues(j.venues);
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, [month]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load when the month changes
    void load();
  }, [load]);

  const djName = useMemo(() => new Map(djs.map((d) => [d.id, d.name])), [djs]);
  const shown = (items ?? []).filter((i) => !venue || i.venue_id === venue);
  const toApprove = (items ?? []).filter((i) => i.status === "proposed" && i.dj_id);

  async function generate() {
    setError(null);
    setNotice(null);
    setResults(null);
    const r = await fetch("/api/admin/schedule/monthly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate", month }) });
    const j = await r.json();
    if (!r.ok) return setError(j.error || "Couldn't make the draft.");
    const linked = (j.needs?.autoLinked ?? []) as { name: string }[];
    setNotice(`Draft ready: ${j.counts.proposed} suggested, ${j.counts.open} still open, ${j.counts.already} already set.${linked.length ? ` Linked ${linked.length} DJ account${linked.length === 1 ? "" : "s"} by matching name: ${linked.map((l) => l.name).join(", ")}.` : ""} Nothing has been booked and no DJ has been told.`);
    await load();
  }

  async function change(key: string, action: string, djId?: string) {
    setRowMsg((m) => ({ ...m, [key]: "" }));
    const r = await fetch("/api/admin/schedule/monthly/item", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month, key, action, djId }) });
    const j = await r.json();
    if (!r.ok) return setRowMsg((m) => ({ ...m, [key]: j.conflict ? `Can't use that DJ: ${j.conflict}` : j.error || "Couldn't change it." }));
    if (j.notes?.length) setRowMsg((m) => ({ ...m, [key]: j.notes.join(" ") }));
    await load();
  }

  async function approve() {
    setConfirmApprove(false);
    setError(null);
    const r = await fetch("/api/admin/schedule/monthly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve", month }) });
    const j = await r.json();
    if (!r.ok) return setError(j.error || "Couldn't approve.");
    setResults(j.results);
    await load();
  }

  const setMonth = (m: string) => router.replace(`/admin/schedule/monthly?month=${m}`);
  const months = [thisMonth(), nextMonth(), (() => { const [y, m] = nextMonth().split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; })()];
  const needs = draft?.needs ?? null;

  return (
    <>
      <PageHeader
        title="Monthly DJ Schedule"
        subtitle="Draft a whole month of venue nights, check it, then approve. Nothing is booked and no DJ is told until you approve."
        tabs={
          <Tabs
            label="Monthly schedule sections"
            items={[{ key: "nights", label: "Nights" }, { key: "links", label: "Account links" }, { key: "notes", label: "Office notes" }]}
            active={tab}
            hrefFor={(k) => `/admin/schedule/monthly?month=${month}&tab=${k}`}
          />
        }
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-6">
        {setup && (
          <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 p-3 text-sm">
            One step first: run <code>supabase/migrations/0087_monthly_dj_schedule.sql</code> in Supabase.
          </p>
        )}
        {error && <p className="rounded-[10px] border border-status-urgent/40 bg-status-urgent/10 p-3 text-sm" role="alert">{error}</p>}
        {notice && <p className="rounded-[10px] border border-status-approved/40 bg-status-approved/10 p-3 text-sm">{notice}</p>}

        {tab === "nights" && (
          <>
            <GlassCard className="flex flex-wrap items-end gap-3 p-4" data-tour="sched-controls">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Month
                <select className="rounded-[8px] border border-border bg-surface px-3 py-2 text-sm text-foreground" value={month} onChange={(e) => setMonth(e.target.value)}>
                  {[...new Set([...months, month])].sort().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Venue
                <select className="rounded-[8px] border border-border bg-surface px-3 py-2 text-sm text-foreground" value={venue} onChange={(e) => setVenue(e.target.value)}>
                  <option value="">All venues</option>
                  {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </label>
              <div className="ml-auto flex flex-wrap gap-2">
                <Button variant="primary" onClick={generate} data-tour="sched-generate"><Sparkles size={15} /> {items?.length ? "Regenerate draft" : "Generate draft"}</Button>
                <Button variant="cta" disabled={!toApprove.length} onClick={() => setConfirmApprove(true)} data-tour="sched-approve"><Check size={15} /> Approve {toApprove.length || ""}</Button>
              </div>
              {draft && <p className="w-full text-xs text-muted">Last drafted {new Date(draft.generated_at).toLocaleString()}. Regenerating keeps locked nights and anything already confirmed.</p>}
            </GlassCard>

            {confirmApprove && (
              <GlassCard className="flex flex-col gap-3 border-status-pending/50 p-4">
                <p className="text-sm"><strong>Approve {toApprove.length} night{toApprove.length === 1 ? "" : "s"}?</strong> Each one is checked again first (the night still open, the DJ still free and not posted N/A). Nights that pass are confirmed in the Availability Hub the same way as confirming there, which updates the shared calendar. Residency nights are offered to the DJ, who gets the usual notification.</p>
                <div className="flex gap-2"><Button variant="cta" onClick={approve}>Yes, approve</Button><Button variant="text" onClick={() => setConfirmApprove(false)}>Not yet</Button></div>
              </GlassCard>
            )}

            {results && (
              <GlassCard className="p-4">
                <h2 className="mb-2 text-sm font-semibold">Approval results</h2>
                <ul className="flex flex-col gap-1 text-sm">
                  {results.map((r) => (
                    <li key={r.key} className="flex gap-2">{r.ok ? <Check size={15} className="mt-0.5 text-status-approved" /> : <X size={15} className="mt-0.5 text-status-urgent" />}{r.message}</li>
                  ))}
                </ul>
              </GlassCard>
            )}

            {needs && (needs.unlinkedAccounts.length > 0 || needs.unlinkedDjs.length > 0 || needs.feedProblems.length > 0 || needs.looseMatches.length > 0) && (
              <GlassCard className="flex flex-col gap-1 p-4 text-sm" data-tour="sched-needs">
                <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={15} className="text-status-pending" /> Needs you</h2>
                {needs.unlinkedAccounts.length > 0 && <p>{needs.unlinkedAccounts.length} members-area account{needs.unlinkedAccounts.length === 1 ? " isn't" : "s aren't"} linked to a CRM DJ, so {needs.unlinkedAccounts.length === 1 ? "that DJ isn't" : "they aren't"} scheduled. <button className="underline" onClick={() => setTab("links")}>Link accounts</button></p>}
                {needs.unlinkedDjs.length > 0 && <p>Not linked yet: {needs.unlinkedDjs.map((d) => d.name).join(", ")}.</p>}
                {needs.looseMatches.length > 0 && <p>{needs.looseMatches.length} calendar name{needs.looseMatches.length === 1 ? " was" : "s were"} matched loosely (for example &ldquo;{needs.looseMatches[0].name}&rdquo; on {dayLabel(needs.looseMatches[0].date)}). Check those nights.</p>}
                {needs.feedProblems.map((f) => <p key={f.venue}>Couldn&apos;t read {f.venue}&apos;s nights: {f.error}</p>)}
                {needs.djsWithoutNotes > 0 && <p className="text-muted">{needs.djsWithoutNotes} DJ{needs.djsWithoutNotes === 1 ? " has" : "s have"} no strengths or readiness yet. <button className="underline" onClick={() => setTab("notes")}>Add office notes</button></p>}
              </GlassCard>
            )}

            {items === null ? (
              <p className="text-sm text-muted">Loading…</p>
            ) : shown.length === 0 ? (
              <GlassCard className="flex flex-col items-center gap-2 p-8 text-center">
                <CalendarRange className="text-muted" />
                <p className="text-sm">No draft for {monthLabel(month)} yet. Press <strong>Generate draft</strong> to read the members area and the shared calendar.</p>
              </GlassCard>
            ) : (
              <div className="flex flex-col gap-2" data-tour="sched-list">
                {shown.map((it) => (
                  <NightRow key={it.shift_key} it={it} djs={djs} djName={djName} msg={rowMsg[it.shift_key]} onChange={change} />
                ))}
              </div>
            )}
          </>
        )}

        {tab === "links" && <LinksPanel />}
        {tab === "notes" && <NotesPanel />}
      </div>
    </>
  );
}

function NightRow({ it, djs, djName, msg, onChange }: { it: Item; djs: Dj[]; djName: Map<string, string>; msg?: string; onChange: (key: string, action: string, djId?: string) => Promise<void> }) {
  const s = STATUS[it.status];
  const editable = it.status === "proposed" || it.status === "open";
  const where = [it.info.venueName, it.info.locationName && it.info.locationName !== it.info.venueName ? it.info.locationName : null].filter(Boolean).join(" · ");
  const lead = it.dj_id ? djName.get(it.dj_id) ?? "DJ" : it.status === "already" ? it.info.currentDjName ?? "" : "";
  return (
    <GlassCard className={cn("grid gap-3 p-4 md:grid-cols-[150px_1fr_260px]", it.status === "open" && "border-status-urgent/40")}>
      <div className="text-sm">
        <div className="font-semibold">{dayLabel(it.shift_date)}</div>
        <div className="text-muted">{it.info.allDay ? "All night" : `${time(it.starts_at)} – ${time(it.ends_at)}`}</div>
      </div>
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{where || "Venue night"}</span>
          {it.source === "residency" && <span className="text-xs text-muted">Residency</span>}
          <StatusChip tone={s.tone}>{s.label}</StatusChip>
          {it.locked && <span className="inline-flex items-center gap-1 text-xs text-muted"><Lock size={12} /> Locked</span>}
        </div>
        <div>
          {lead ? <><strong>{lead}</strong>{it.availability && <span className="text-muted"> · {it.availability}</span>}</> : <span className="text-muted">No DJ yet</span>}
          {it.backup_dj_id && (
            <span className="text-muted"> · Backup: {djName.get(it.backup_dj_id) ?? "DJ"}{it.info.backupAlsoOn?.length ? ` (also backup on ${it.info.backupAlsoOn.length} other night${it.info.backupAlsoOn.length === 1 ? "" : "s"})` : ""}</span>
          )}
        </div>
        {it.reasons.length > 0 && <ul className="text-xs text-muted">{it.reasons.slice(0, 4).map((r, i) => <li key={i}>• {r.text}</li>)}</ul>}
        {it.blockers.length > 0 && <ul className="text-xs text-status-urgent">{it.blockers.slice(0, 4).map((r, i) => <li key={i}>• {r.text}</li>)}</ul>}
        {msg && <p className="text-xs font-semibold text-status-pending" role="status">{msg}</p>}
      </div>
      {editable ? (
        <div className="flex flex-col gap-2" data-tour="sched-row-actions">
          <select
            aria-label="Pick a DJ"
            className="rounded-[8px] border border-border bg-surface px-2 py-1.5 text-sm"
            value=""
            onChange={(e) => e.target.value && void onChange(it.shift_key, "swap", e.target.value)}
          >
            <option value="">{it.dj_id ? "Swap DJ…" : "Pick a DJ…"}</option>
            {djs.filter((d) => d.linked && d.id !== it.dj_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="secondary" onClick={() => onChange(it.shift_key, it.locked ? "unlock" : "lock")}>{it.locked ? <><LockOpen size={13} /> Unlock</> : <><Lock size={13} /> Lock</>}</Button>
            {it.dj_id && <Button size="sm" variant="text" onClick={() => onChange(it.shift_key, "clear")}>Leave open</Button>}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">{it.status === "approved" ? "Confirmed in the Availability Hub." : "Already confirmed or tagged on the shared calendar. Change it in the Availability Hub."}</p>
      )}
    </GlassCard>
  );
}

type Account = { wp_user_id: number; name: string; email: string; linkedDjId: string | null; suggestedDjId: string | null };

function LinksPanel() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [djs, setDjs] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<number, string>>({});
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/schedule/links", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) {
      setAccounts([]);
      return setError(j.error || "Couldn't read the members area.");
    }
    setAccounts(j.accounts);
    setDjs(j.djs);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);
  async function link(wpUserId: number, djId: string) {
    const r = await fetch("/api/admin/schedule/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wpUserId, djId }) });
    if (!r.ok) setError((await r.json()).error || "Couldn't link.");
    await load();
  }
  async function unlink(djId: string) {
    await fetch("/api/admin/schedule/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ djId, unlink: true }) });
    await load();
  }
  const name = (id: string | null) => djs.find((d) => d.id === id)?.name ?? "";
  return (
    <GlassCard className="flex flex-col gap-3 p-4" data-tour="sched-links">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Link2 size={15} /> Members-area accounts → CRM DJs</h2>
      <p className="text-sm text-muted">Each DJ&apos;s members-area account (where they mark availability) is linked to their CRM DJ profile once. Suggestions match by email; nothing is linked until you press Link. Unlinked DJs aren&apos;t scheduled.</p>
      {error && <p className="text-sm text-status-urgent" role="alert">{error}</p>}
      {accounts === null ? <p className="text-sm text-muted">Reading the members area…</p> : (
        <ul className="divide-y divide-border">
          {accounts.map((a) => (
            <li key={a.wp_user_id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <div className="min-w-[180px]"><div className="font-semibold">{a.name}</div><div className="text-xs text-muted">{a.email}</div></div>
              {a.linkedDjId ? (
                <><span className="text-status-approved">Linked to {name(a.linkedDjId)}</span><Button size="sm" variant="text" onClick={() => unlink(a.linkedDjId!)}>Unlink</Button></>
              ) : (
                <>
                  <select className="rounded-[8px] border border-border bg-surface px-2 py-1.5 text-sm" value={pick[a.wp_user_id] ?? a.suggestedDjId ?? ""} onChange={(e) => setPick((p) => ({ ...p, [a.wp_user_id]: e.target.value }))}>
                    <option value="">Pick the CRM DJ…</option>
                    {djs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.id === a.suggestedDjId ? " (same email)" : ""}</option>)}
                  </select>
                  <Button size="sm" variant="primary" disabled={!(pick[a.wp_user_id] ?? a.suggestedDjId)} onClick={() => link(a.wp_user_id, (pick[a.wp_user_id] ?? a.suggestedDjId)!)}>Link</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

type Notes = {
  tagsList: string[];
  placement: { dj_id: string; strengths: string[]; readiness: string | null; note: string | null }[];
  demand: { id: string; venue_id: string; location_id: string; dj_id: string; kind: "required" | "preferred"; weekdays: number[] | null }[];
  shiftTags: { id: string; venue_id: string; location_id: string; weekday: number | null; tag: string }[];
  venues: { id: string; name: string; locations: { id: string; name: string }[] }[];
  djs: { id: string; name: string }[];
};
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const READINESS: Record<string, string> = { solo_regular: "Ready for a regular solo night", busier_room: "Ready for a busier room", paired: "Pair with someone first" };

function NotesPanel() {
  const [n, setN] = useState<Notes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dem, setDem] = useState({ venue: "", location: "", dj: "", kind: "preferred", weekday: "" });
  const [tag, setTag] = useState({ venue: "", location: "", weekday: "", tag: "" });
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/schedule/notes", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) return setError(j.error || "Couldn't load the notes.");
    setN(j);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);
  async function post(body: Record<string, unknown>) {
    setError(null);
    const r = await fetch("/api/admin/schedule/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) setError((await r.json()).error || "Couldn't save.");
    await load();
  }
  if (!n) return <p className="text-sm text-muted">{error ?? "Loading…"}</p>;
  const djName = (id: string) => n.djs.find((d) => d.id === id)?.name ?? "DJ";
  const where = (v: string, l: string) => { const ven = n.venues.find((x) => x.id === v); return [ven?.name, ven?.locations.find((x) => x.id === l)?.name].filter(Boolean).join(" · "); };
  const locs = (v: string) => n.venues.find((x) => x.id === v)?.locations ?? [];
  const sel = "rounded-[8px] border border-border bg-surface px-2 py-1.5 text-sm";
  return (
    <div className="flex flex-col gap-4" data-tour="sched-notes">
      {error && <p className="text-sm text-status-urgent" role="alert">{error}</p>}
      <GlassCard className="flex flex-col gap-3 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><NotebookPen size={15} /> DJ strengths and readiness</h2>
        <p className="text-sm text-muted">Office-only. Strengths match the kind of night a location runs; readiness lets the draft give a growing DJ a suitable night.</p>
        <ul className="divide-y divide-border">
          {n.djs.map((d) => {
            const p = n.placement.find((x) => x.dj_id === d.id) ?? { dj_id: d.id, strengths: [], readiness: null, note: null };
            return (
              <li key={d.id} className="flex flex-col gap-2 py-3 text-sm md:flex-row md:items-start">
                <span className="w-40 shrink-0 font-semibold">{d.name}</span>
                <div className="flex flex-1 flex-wrap gap-1">
                  {n.tagsList.map((t) => {
                    const on = p.strengths.includes(t);
                    return (
                      <button key={t} type="button" aria-pressed={on} onClick={() => post({ kind: "placement", djId: d.id, strengths: on ? p.strengths.filter((x) => x !== t) : [...p.strengths, t], readiness: p.readiness, note: p.note })}
                        className={cn("rounded-full border px-2 py-0.5 text-xs transition-colors duration-200", on ? "border-gold bg-gold/15 text-foreground" : "border-border text-muted")}>
                        {tagLabel(t)}
                      </button>
                    );
                  })}
                </div>
                <select className={sel} value={p.readiness ?? ""} onChange={(e) => post({ kind: "placement", djId: d.id, strengths: p.strengths, readiness: e.target.value || null, note: p.note })}>
                  <option value="">Readiness: not set</option>
                  {Object.entries(READINESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
      </GlassCard>

      <GlassCard className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">Venue requests</h2>
        <p className="text-sm text-muted">A requirement means only that DJ is drafted there (the night stays open if they can&apos;t). A preference gives them a strong lead. Night-by-night requests from the venue portal are used too.</p>
        <ul className="text-sm">
          {n.demand.map((d) => (
            <li key={d.id} className="flex items-center gap-2 py-1">
              <span><strong>{djName(d.dj_id)}</strong> {d.kind === "required" ? "required" : "preferred"} at {where(d.venue_id, d.location_id)}{d.weekdays?.length ? ` on ${d.weekdays.map((w) => WEEKDAYS[w]).join(", ")}` : ""}</span>
              <Button size="sm" variant="text" onClick={() => post({ kind: "demand_remove", id: d.id })}>Remove</Button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={dem.venue} onChange={(e) => setDem({ ...dem, venue: e.target.value, location: "" })}><option value="">Venue…</option>{n.venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          {locs(dem.venue).length > 0 && <select className={sel} value={dem.location} onChange={(e) => setDem({ ...dem, location: e.target.value })}><option value="">Every location</option>{locs(dem.venue).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
          <select className={sel} value={dem.dj} onChange={(e) => setDem({ ...dem, dj: e.target.value })}><option value="">DJ…</option>{n.djs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <select className={sel} value={dem.kind} onChange={(e) => setDem({ ...dem, kind: e.target.value })}><option value="preferred">Preferred</option><option value="required">Required</option></select>
          <select className={sel} value={dem.weekday} onChange={(e) => setDem({ ...dem, weekday: e.target.value })}><option value="">Any day</option>{WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</select>
          <Button size="sm" variant="primary" disabled={!dem.venue || !dem.dj} onClick={() => post({ kind: "demand_add", venueId: dem.venue, locationId: dem.location, djId: dem.dj, demand: dem.kind, weekdays: dem.weekday === "" ? [] : [Number(dem.weekday)] })}>Add</Button>
        </div>
      </GlassCard>

      <GlassCard className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">What kind of night each location runs</h2>
        <ul className="text-sm">
          {n.shiftTags.map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-1">
              <span>{where(t.venue_id, t.location_id)}{t.weekday !== null ? ` · ${WEEKDAYS[t.weekday]}` : ""}: <strong>{tagLabel(t.tag)}</strong></span>
              <Button size="sm" variant="text" onClick={() => post({ kind: "tag_remove", id: t.id })}>Remove</Button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={tag.venue} onChange={(e) => setTag({ ...tag, venue: e.target.value, location: "" })}><option value="">Venue…</option>{n.venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          {locs(tag.venue).length > 0 && <select className={sel} value={tag.location} onChange={(e) => setTag({ ...tag, location: e.target.value })}><option value="">Every location</option>{locs(tag.venue).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
          <select className={sel} value={tag.weekday} onChange={(e) => setTag({ ...tag, weekday: e.target.value })}><option value="">Any day</option>{WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</select>
          <select className={sel} value={tag.tag} onChange={(e) => setTag({ ...tag, tag: e.target.value })}><option value="">Kind of night…</option>{n.tagsList.map((t) => <option key={t} value={t}>{tagLabel(t)}</option>)}</select>
          <Button size="sm" variant="primary" disabled={!tag.venue || !tag.tag} onClick={() => post({ kind: "tag_add", venueId: tag.venue, locationId: tag.location, weekday: tag.weekday, tag: tag.tag })}>Add</Button>
        </div>
      </GlassCard>
    </div>
  );
}
