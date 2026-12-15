"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CopyPlus, ExternalLink, GraduationCap } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { SideDrawer } from "@/components/ui/side-drawer";

interface SchoolAdmin {
  school: boolean;
  ready?: boolean;
  status?: string;
  packageName?: string | null;
  packageIncludesLive?: boolean;
  liveRequests?: boolean;
  liveOpen?: boolean;
  title?: string;
  room?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  client?: { name: string; email: string | null; phone: string | null } | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Admin → project Details, school dances only: live QR requests and "Duplicate for next year". Renders nothing for other events. */
export function SchoolEventCard({ eventId, eventCode }: { eventId: string; eventCode?: string | null }) {
  const router = useRouter();
  const [d, setD] = useState<SchoolAdmin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dupOpen, setDupOpen] = useState(false);

  async function load() {
    const r = await fetch(`/api/admin/events/${eventId}/school`);
    const j = await r.json().catch(() => ({}));
    if (r.ok) setD(j);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads this project's school details
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  if (!d?.school) return null;

  async function toggleLive(v: boolean) {
    setError(null);
    const r = await fetch(`/api/admin/events/${eventId}/school`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ liveRequests: v }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setError(j.error || "Couldn't update.");
    await load();
  }

  return (
    <GlassCard className="flex flex-col gap-3" data-tour="project-school-card">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <GraduationCap size={16} className="text-gold" aria-hidden /> School dance
      </p>
      <RoomField eventId={eventId} room={d.room ?? null} onSaved={load} />
      <p className="text-sm">
        <span className="text-muted">Package: </span>
        {d.packageName ? <strong>{d.packageName}</strong> : <span className="text-muted">Not chosen yet</span>}
      </p>
      <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-border p-3" data-tour="project-school-live">
        <ToggleSwitch checked={!!d.liveRequests} label="Live QR requests" onChange={(v) => void toggleLive(v)} disabled={d.ready === false} />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Live QR song requests</p>
          <p className="text-xs text-muted">
            {d.ready === false
              ? "Needs migration 0074."
              : d.liveRequests
                ? d.liveOpen
                  ? "On. Students can request; the DJ approves, skips or queues each one. The school can switch requests on and off from its Music & Requests tab."
                  : "Included. The school gets its link, code and QR code, and the on/off switch, once the booking is confirmed."
                : d.packageIncludesLive
                  ? "Off, though the requested package includes it."
                  : "Off. Comes with the packages that include live requests; turn on to include it anyway."}
          </p>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-status-declined">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setDupOpen(true)} data-tour="project-school-duplicate">
          <CopyPlus size={14} aria-hidden /> Duplicate for next year
        </Button>
        <a href={`/portal/events/${eventId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-[8px] px-2 text-xs text-gold-dim hover:underline" data-tour="project-school-client-view">
          <ExternalLink size={13} aria-hidden /> See the school&apos;s view
        </a>
        {eventCode && (
          <a href={`/dance?code=${encodeURIComponent(eventCode)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-[8px] px-2 text-xs text-gold-dim hover:underline" data-tour="project-school-student-view">
            <ExternalLink size={13} aria-hidden /> Student request page
          </a>
        )}
      </div>
      {dupOpen && <DuplicateDialog eventId={eventId} d={d} onClose={() => setDupOpen(false)} onDone={(newId) => router.push(`/admin/events/${newId}?tab=Details`)} />}
    </GlassCard>
  );
}

function DuplicateDialog({ eventId, d, onClose, onDone }: { eventId: string; d: SchoolAdmin; onClose: () => void; onDone: (id: string) => void }) {
  const start = d.startsAt ? new Date(d.startsAt) : null;
  const end = d.endsAt ? new Date(d.endsAt) : null;
  // Same weekday, 52 weeks later.
  const [date, setDate] = useState(start ? localDate(new Date(start.getTime() + 364 * 86400_000)) : "");
  const nextYear = start ? start.getFullYear() + 1 : new Date().getFullYear() + 1;
  const [title, setTitle] = useState((d.title ?? "").replace(/\b(20\d\d)\b/, (y) => String(Number(y) + 1)));
  const [checks, setChecks] = useState({ contacts: false, pkg: false, price: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = checks.contacts && checks.pkg && checks.price;

  async function submit() {
    if (!date || !all) return;
    setBusy(true);
    setError(null);
    // Keep the original's local start time and length.
    const hm = start ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : "19:00";
    const startsAt = new Date(`${date}T${hm}`);
    const endsAt = end && start ? new Date(startsAt.getTime() + (end.getTime() - start.getTime())) : null;
    try {
      const r = await fetch(`/api/admin/events/${eventId}/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startsAt: startsAt.toISOString(), endsAt: endsAt?.toISOString() ?? null, title, confirmed: true })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't duplicate.");
      onDone(j.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't duplicate.");
      setBusy(false);
    }
  }

  const box = (k: keyof typeof checks, label: React.ReactNode) => (
    <label className="flex min-h-11 items-start gap-2 text-sm">
      <input type="checkbox" checked={checks[k]} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} className="mt-1 accent-[var(--gold)]" />
      <span>{label}</span>
    </label>
  );

  return (
    <SideDrawer open onClose={onClose} title="Duplicate for next year">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Makes a new draft for {nextYear} with the same school, venue, load-in notes, music rules and timeline (times cleared). Contracts, payments, messages, song requests, the DJ, package and price stay with this dance.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs uppercase tracking-wide text-muted">Project name</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-[10px] border border-border bg-panel px-3 py-2.5 text-sm focus:border-gold focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs uppercase tracking-wide text-muted">New date</span>
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-fit rounded-[10px] border border-border bg-panel px-3 py-2.5 text-sm focus:border-gold focus:outline-none" />
          <span className="text-xs text-muted">Pre-filled with the same weekday next year. Check it against the school&apos;s calendar.</span>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-xs uppercase tracking-wide text-muted">Before creating it</legend>
          {box("contacts", <>I&apos;ll confirm the school&apos;s contact{d.client ? <> (now <b>{d.client.name || d.client.email}</b>{d.client.email ? `, ${d.client.email}` : ""})</> : null} and day-of contacts.</>)}
          {box("pkg", <>The package isn&apos;t copied; the school chooses it again.</>)}
          {box("price", <>The price isn&apos;t copied; I&apos;ll quote it again.</>)}
        </fieldset>
        {error && <p role="alert" className="text-sm text-status-declined">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="cta" onClick={() => void submit()} disabled={!date || !all || busy}>
            {busy ? "Creating…" : "Create draft"}
          </Button>
        </div>
      </div>
    </SideDrawer>
  );
}

/** The room or space at the school (e.g. "Main Gym"). Blank until the school says. */
function RoomField({ eventId, room, onSaved }: { eventId: string; room: string | null; onSaved: () => void }) {
  const [v, setV] = useState(room ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-end gap-2" data-tour="project-school-room">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Room or space
        <input value={v} onChange={(e) => (setV(e.target.value), setState("idle"))} placeholder="Not given yet" maxLength={80} className="rounded-[10px] border border-border bg-panel px-3 py-2 text-sm text-foreground focus:border-gold focus:outline-none" />
      </label>
      <Button
        variant="secondary"
        size="sm"
        disabled={state === "saving" || v.trim() === (room ?? "")}
        onClick={async () => {
          setState("saving");
          const r = await fetch(`/api/admin/events/${eventId}/school`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room: v }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            setState("error");
            setErr(j.error || "Couldn't save.");
            return;
          }
          setState("saved");
          onSaved();
        }}
      >
        {state === "saving" ? "Saving…" : "Save room"}
      </Button>
      <span role="status" className="text-xs text-muted">{state === "saved" ? "Saved." : state === "error" ? err : ""}</span>
    </div>
  );
}
