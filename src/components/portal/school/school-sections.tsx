"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import { ArrowRight, Ban, CalendarClock, Check, ChevronDown, Contact, Copy, Download, ExternalLink, Megaphone, Music2, Radio, ShieldCheck, Truck, X } from "lucide-react";
import Link from "next/link";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { FieldGroup, INPUT } from "@/components/layout/grid";
import { cn } from "@/lib/utils";
import { CLEAN_EDIT_OPTIONS, SCHOOL_TIMELINE_STARTERS, nextAction, type CleanEdits, type MusicCue } from "@/lib/school/events";
import { musicRuleProblem } from "@/lib/venue/kinds";
import { SchoolProgress, priceText, type SchoolInfo } from "./school-booking";

type Timeline = { time: string; label: string; note?: string }[];
type Contacts = { role: string; name: string; phone?: string; email?: string }[];

/** One PATCH with save feedback: "Saving…", "Saved", or the server's reason. */
function useSave(eventId: string) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  async function save(body: Record<string, unknown>) {
    setState("saving");
    setError(null);
    try {
      const r = await fetch(`/api/portal/events/${eventId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't save. Try again.");
      setState("saved");
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    }
  }
  return { state, error, save, dirty: () => state === "saved" && setState("idle") };
}

function SaveBar({ s, onSave, label, note }: { s: ReturnType<typeof useSave>; onSave: () => void; label: string; note: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="cta" onClick={onSave} disabled={s.state === "saving"} className="w-fit">
        {s.state === "saving" ? "Saving…" : label}
      </Button>
      <span role="status" aria-live="polite" className={cn("text-sm", s.state === "error" ? "text-status-declined" : s.state === "saved" ? "text-status-approved" : "text-muted")}>
        {s.state === "saved" ? "Saved. Your DJ sees this now." : s.state === "error" ? s.error : note}
      </span>
    </div>
  );
}

/** A section that opens and closes; open by default when it has content. */
function Expand({ id, icon: Icon, title, summary, defaultOpen, children }: { id: string; icon: typeof Music2; title: string; summary: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <section className="rounded-[16px] border border-border bg-[var(--card)] shadow-card" id={id}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 rounded-[16px] px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/12 text-gold-dim">
            <Icon size={17} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{title}</span>
            <span className="block truncate text-xs text-muted">{summary}</span>
          </span>
          <ChevronDown size={18} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={`${id}-body`} className="flex flex-col gap-3 border-t border-border px-5 pb-5 pt-4">
          {children}
        </div>
      )}
    </section>
  );
}

function SongEditor({ id, items, setItems, placeholder, check }: { id: string; items: string[]; setItems: (v: string[]) => void; placeholder: string; check?: (song: string) => string | null }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    setItems([...items, v]);
    setDraft("");
  };
  return (
    <>
      {items.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-[12px] border border-border">
          {items.map((song, i) => {
            const warn = check?.(song);
            return (
              <li key={`${song}-${i}`} className="flex items-start gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {song}
                  {warn && <span className="block text-xs text-status-declined">{warn}</span>}
                </span>
                <button type="button" onClick={() => setItems(items.filter((_, x) => x !== i))} aria-label={`Remove ${song}`} className="rounded-[6px] p-1 text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing added yet.</p>
      )}
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={id}>
          {placeholder}
        </label>
        <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} placeholder="Song title - Artist" className={INPUT} />
        <button type="button" onClick={add} className="min-h-11 shrink-0 rounded-[10px] border border-border px-4 text-sm font-medium hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          Add
        </button>
      </div>
    </>
  );
}

/** Music & Requests: songs, clean-edit rules, announcements, and live QR requests when the package includes them. */
export function SchoolMusicTab({ eventId, info, initialMust, initialSkip, eventCode, title }: { eventId: string; info: SchoolInfo; initialMust: string[]; initialSkip: string[]; eventCode: string; title: string }) {
  const [must, setMust] = useState(initialMust);
  const [skip, setSkip] = useState(initialSkip);
  const [clean, setClean] = useState<CleanEdits>(info.music.cleanEdits);
  const [cleanNotes, setCleanNotes] = useState(info.music.cleanNotes);
  const [cues, setCues] = useState<MusicCue[]>(info.music.cues);
  const s = useSave(eventId);
  const rules = info.rules;
  const check = (song: string) => {
    if (!rules) return null;
    const [t, ...a] = song.split(/\s+[-–—]\s+/);
    return musicRuleProblem(rules, { title: t, artist: a.join(" - ") || null });
  };
  const touch = <T,>(fn: (v: T) => void) => (v: T) => (fn(v), s.dirty());
  const cleanLabel = CLEAN_EDIT_OPTIONS.find((o) => o.id === clean)?.label ?? "";

  return (
    <div className="mt-6 flex flex-col gap-4" data-tour="school-music">
      <div>
        <h2 className="font-display text-[28px] font-light leading-tight">Music &amp; Requests</h2>
        <p className="mt-1 text-sm text-muted">Tell your DJ what to play, what to skip, and how to handle explicit songs. Everything saved here goes straight to your DJ&apos;s plan for {title}.</p>
      </div>
      {rules && (rules.cleanOnly || rules.blockedArtists.length > 0 || rules.blockedSongs.length > 0 || rules.note) && (
        <p className="flex items-start gap-2 rounded-[12px] border border-border bg-panel/60 px-4 py-3 text-sm">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gold-dim" aria-hidden />
          <span>
            Your school&apos;s rules apply to every dance{rules.cleanOnly ? ": clean versions only" : ""}
            {rules.blockedArtists.length ? `; artists not played: ${rules.blockedArtists.join(", ")}` : ""}.{rules.note ? ` ${rules.note}` : ""}
          </span>
        </p>
      )}

      <Expand id="songs-must" icon={Music2} title="Must-play songs" summary={must.length ? `${must.length} song${must.length === 1 ? "" : "s"}` : "Songs the DJ should play"} defaultOpen>
        <SongEditor id="must-new" items={must} setItems={touch(setMust)} placeholder="Add a must-play song" check={check} />
      </Expand>
      <Expand id="songs-skip" icon={Ban} title="Do-not-play songs" summary={skip.length ? `${skip.length} song${skip.length === 1 ? "" : "s"}` : "Songs or artists to skip"} defaultOpen={skip.length > 0}>
        <SongEditor id="skip-new" items={skip} setItems={touch(setSkip)} placeholder="Add a song to skip" />
      </Expand>
      <Expand id="songs-clean" icon={ShieldCheck} title="Clean edits" summary={cleanLabel}>
        <div role="radiogroup" aria-label="Clean edits" className="grid gap-2 sm:grid-cols-3">
          {CLEAN_EDIT_OPTIONS.map((o) => {
            const disabled = rules?.cleanOnly && o.id !== "clean_only";
            return (
              <label key={o.id} className={cn("flex min-h-11 cursor-pointer gap-2 rounded-[12px] border p-3 text-sm focus-within:ring-2 focus-within:ring-gold", clean === o.id ? "border-gold bg-gold/8" : "border-border", disabled && "cursor-not-allowed opacity-50")}>
                <input type="radio" name="clean-edits" value={o.id} checked={clean === o.id} disabled={disabled} onChange={() => (setClean(o.id), s.dirty())} className="mt-0.5 accent-[var(--gold)]" />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {rules?.cleanOnly && <p className="text-xs text-muted">Your school requires clean versions, so the other options are off.</p>}
        <FieldGroup label="Anything else about language or content" htmlFor="clean-notes">
          <textarea id="clean-notes" value={cleanNotes} onChange={(e) => (setCleanNotes(e.target.value), s.dirty())} placeholder="e.g. no songs about drinking" className={`${INPUT} min-h-[72px] resize-y`} />
        </FieldGroup>
      </Expand>
      <Expand id="songs-cues" icon={Megaphone} title="Announcements & cues" summary={cues.length ? `${cues.length} planned` : "Crowning, last song, slow dance…"}>
        {cues.map((c, i) => (
          <fieldset key={i} className="grid gap-2 rounded-[12px] border border-border p-2.5 sm:grid-cols-[110px_1fr_1fr_auto]">
            <legend className="sr-only">Cue {i + 1}</legend>
            <input aria-label="Time" value={c.time} onChange={(e) => (setCues(cues.map((x, j) => (j === i ? { ...x, time: e.target.value } : x))), s.dirty())} placeholder="9:30 PM" className={INPUT} />
            <input aria-label="What happens" value={c.label} onChange={(e) => (setCues(cues.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))), s.dirty())} placeholder="Announce king & queen" className={INPUT} />
            <input aria-label="Song or note" value={c.note ?? ""} onChange={(e) => (setCues(cues.map((x, j) => (j === i ? { ...x, note: e.target.value } : x))), s.dirty())} placeholder="Song or script (optional)" className={INPUT} />
            <button type="button" onClick={() => (setCues(cues.filter((_, j) => j !== i)), s.dirty())} className="min-h-11 rounded-[10px] px-2 text-xs text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              Remove
            </button>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          {["Crowning announcement", "Slow dance", "Last song"].filter((l) => !cues.some((c) => c.label === l)).map((l) => (
            <button key={l} type="button" onClick={() => (setCues([...cues, { time: "", label: l }]), s.dirty())} className="min-h-9 rounded-full border border-border px-3 text-xs hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              + {l}
            </button>
          ))}
          <button type="button" onClick={() => (setCues([...cues, { time: "", label: "" }]), s.dirty())} className="min-h-9 rounded-full border border-border px-3 text-xs hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
            + Another cue
          </button>
        </div>
      </Expand>

      <SaveBar s={s} label="Save music plan" note="Saves songs, clean edits and cues." onSave={() => void s.save({ mustPlay: must, doNotPlay: skip, schoolMusic: { cleanEdits: clean, cleanNotes, cues } })} />

      <LiveRequestsCard eventId={eventId} info={info} eventCode={eventCode} />
    </div>
  );
}

function LiveRequestsCard({ eventId, info, eventCode }: { eventId: string; info: SchoolInfo; eventCode: string }) {
  const lr = info.liveRequests;
  const [open, setOpen] = useState(lr.open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  // The site's own address, read after hydration so server and browser render the same.
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );
  const code = lr.code ?? eventCode;
  const url = lr.link && origin ? `${origin}${lr.link}` : null;
  const preview = lr.previewLink ?? (code ? `/dance?code=${encodeURIComponent(code)}&preview=1` : null);
  const booked = info.progress.find((p) => p.key === "confirm")?.state === "done";
  const withIt = info.packages.filter((p) => p.entitlements?.live_requests).map((p) => p.name);
  useEffect(() => {
    if (!url) return;
    let live = true;
    QRCode.toDataURL(url, { width: 720, margin: 2 }).then((d) => live && setQr(d)).catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);

  async function toggle(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/portal/events/${eventId}/student-requests`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't change that. Try again.");
      setOpen(j.open === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change that. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function copy(what: "code" | "link", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setError("Couldn't copy. Select it and copy it yourself.");
    }
  }

  const status = !lr.eligible
    ? lr.included
      ? "Included in your package. You can turn it on once your date is secured."
      : withIt.length
        ? `Comes with ${withIt.join(" and ")}.`
        : "Not part of your package."
    : open
      ? "On. Students can request songs with your link or code."
      : "Off. Students see the page, but can't send requests until you turn it on.";

  return (
    <GlassCard id="live-requests" className="flex scroll-mt-24 flex-col gap-4" data-tour="school-live-requests">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/12 text-gold-dim">
          <Radio size={17} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">Student song requests</p>
          <p className="text-sm text-muted">
            Students open your link (or go to the request page and type your dance code), browse DJ Picks, Popular, Top 40 and TikTok tracks or search any song, and request it. No Spotify account needed. Your DJ checks every request against your rules before anything plays.
          </p>
        </div>
        {lr.eligible && (
          <div className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5" data-tour="school-live-switch">
            <ToggleSwitch checked={open} onChange={(v) => void toggle(v)} disabled={busy || !lr.canManage} label="Student song requests" />
            <span className="text-sm font-semibold">{open ? "On" : "Off"}</span>
          </div>
        )}
      </div>
      <p className={cn("rounded-[10px] px-3 py-2 text-sm", lr.eligible && open ? "bg-status-confirmed/10 text-foreground" : "bg-panel text-muted")} role="status">
        {status}
        {lr.eligible && !lr.canManage && " Only the school's own login can switch this; the DJ can pause it from the DJ dashboard."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-status-declined">
          {error}
        </p>
      )}

      {code && (lr.included || lr.eligible) && (
        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]" data-tour="school-live-code">
          {lr.eligible && url ? (
            qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- generated data URL
              <img src={qr} alt={`QR code that opens ${url}`} className={cn("h-36 w-36 rounded-[10px] bg-white p-2", !open && "opacity-60")} />
            ) : (
              <div className="h-36 w-36 animate-pulse rounded-[10px] bg-panel" aria-hidden />
            )
          ) : null}
          <div className="flex min-w-0 flex-col gap-3 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Dance code</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded-[10px] border border-border bg-panel px-3 py-1.5 font-mono text-xl font-bold tracking-[0.18em]">{code}</span>
                <Button variant="secondary" size="sm" onClick={() => void copy("code", code)}>
                  {copied === "code" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied === "code" ? "Copied" : "Copy code"}
                </Button>
              </div>
            </div>
            {url && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Student link</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-all text-muted">{url}</span>
                  <Button variant="secondary" size="sm" onClick={() => void copy("link", url)}>
                    {copied === "link" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied === "link" ? "Copied" : "Copy link"}
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {preview && (
                <a href={preview} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-border px-5 font-semibold hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" data-tour="school-live-preview">
                  <ExternalLink size={15} aria-hidden /> See what students see
                </a>
              )}
              {qr && (
                <a href={qr} download={`${code}-song-requests-qr.png`} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-gold px-5 font-semibold text-[#1a140b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2">
                  <Download size={15} aria-hidden /> Download QR code
                </a>
              )}
            </div>
            <p className="text-xs text-muted">
              {lr.eligible
                ? "Print the QR code on posters or table cards, or share the link and code in announcements. Turn requests off any time; your DJ can pause them during the dance too."
                : "The link and QR code appear here once your date is secured. The preview shows the song selection; nothing is sent from it."}
            </p>
          </div>
        </div>
      )}

      {!lr.included && !lr.eligible && (
        <div className="flex flex-wrap items-center gap-3">
          {preview && (
            <a href={preview} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-border px-5 font-semibold hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" data-tour="school-live-preview">
              <ExternalLink size={15} aria-hidden /> See what students see
            </a>
          )}
          {!booked ? (
            <Link href={`/portal/events/${eventId}/plan`} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-gold px-5 font-semibold text-[#1a140b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2">
              Choose your package <ArrowRight size={15} aria-hidden />
            </Link>
          ) : (
            <p className="text-sm text-muted">Want to add it? Message Digital Crate DJs from Files &amp; Messages.</p>
          )}
        </div>
      )}
    </GlassCard>
  );
}

/** Event Planner: the day-of timeline, load-in, and the adults to call on the night. */
export function SchoolPlannerTab({ eventId, initialTimeline, initialLoadIn, initialContacts }: { eventId: string; initialTimeline: Timeline; initialLoadIn: string; initialContacts: Contacts }) {
  const [timeline, setTimeline] = useState<Timeline>(initialTimeline.length ? initialTimeline : SCHOOL_TIMELINE_STARTERS.map((label) => ({ time: "", label })));
  const [loadIn, setLoadIn] = useState(initialLoadIn);
  const [contacts, setContacts] = useState<Contacts>(initialContacts);
  const s = useSave(eventId);
  const setT = (v: Timeline) => (setTimeline(v), s.dirty());
  const setC = (v: Contacts) => (setContacts(v), s.dirty());

  return (
    <div className="mt-6 flex flex-col gap-4" data-tour="school-planner">
      <div>
        <h2 className="font-display text-[28px] font-light leading-tight">Event Planner</h2>
        <p className="mt-1 text-sm text-muted">Fill in clock times for the night, how your DJ gets in, and who to find on the day. Blank rows aren&apos;t saved.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <GlassCard className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-base font-semibold">
            <CalendarClock size={17} className="text-gold-dim" aria-hidden /> Timeline
          </p>
          {timeline.map((t, i) => (
            <fieldset key={i} className="grid gap-2 sm:grid-cols-[110px_1fr_1fr_auto]">
              <legend className="sr-only">Timeline row {i + 1}</legend>
              <input aria-label="Time" value={t.time} onChange={(e) => setT(timeline.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} placeholder="7:00 PM" className={INPUT} />
              <input aria-label="What happens" value={t.label} onChange={(e) => setT(timeline.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Doors open" className={INPUT} />
              <input aria-label="Note" value={t.note ?? ""} onChange={(e) => setT(timeline.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} placeholder="Note (optional)" className={INPUT} />
              <button type="button" onClick={() => setT(timeline.filter((_, j) => j !== i))} aria-label={`Remove ${t.label || "row"}`} className="min-h-11 rounded-[10px] px-2 text-xs text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                Remove
              </button>
            </fieldset>
          ))}
          <Button variant="secondary" size="sm" className="w-fit" onClick={() => setT([...timeline, { time: "", label: "" }])}>
            + Add a moment
          </Button>
        </GlassCard>
        <div className="flex flex-col gap-4">
          <GlassCard className="flex flex-col gap-3">
            <p className="flex items-center gap-2 text-base font-semibold">
              <Truck size={17} className="text-gold-dim" aria-hidden /> Load-in
            </p>
            <FieldGroup label="Which door, where to park, who lets the DJ in" htmlFor="load-in">
              <textarea id="load-in" value={loadIn} onChange={(e) => (setLoadIn(e.target.value), s.dirty())} placeholder="e.g. Gym loading door on the north side, custodian Mike opens at 5:30" className={`${INPUT} min-h-[110px] resize-y`} />
            </FieldGroup>
          </GlassCard>
          <GlassCard className="flex flex-col gap-3">
            <p className="flex items-center gap-2 text-base font-semibold">
              <Contact size={17} className="text-gold-dim" aria-hidden /> Day-of contacts
            </p>
            <p className="text-xs text-muted">The staff your DJ should find on the night: dance lead, chaperone, custodian.</p>
            {contacts.map((c, i) => (
              <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-[12px] border border-border p-2.5">
                <legend className="sr-only">Contact {i + 1}</legend>
                <input aria-label="Role" value={c.role} onChange={(e) => setC(contacts.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} placeholder="Role (e.g. Dance lead)" className={INPUT} />
                <input aria-label="Name" value={c.name} onChange={(e) => setC(contacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" className={INPUT} />
                <input aria-label="Phone" type="tel" value={c.phone ?? ""} onChange={(e) => setC(contacts.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} placeholder="Phone" className={INPUT} />
                <input aria-label="Email" type="email" value={c.email ?? ""} onChange={(e) => setC(contacts.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} placeholder="Email" className={INPUT} />
                <button type="button" onClick={() => setC(contacts.filter((_, j) => j !== i))} className="col-span-2 justify-self-end rounded-[8px] px-2 py-0.5 text-xs text-muted hover:text-status-declined focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  Remove
                </button>
              </fieldset>
            ))}
            <Button variant="secondary" size="sm" className="w-fit" onClick={() => setC([...contacts, { role: "", name: "" }])}>
              + Add contact
            </Button>
          </GlassCard>
        </div>
      </div>
      <SaveBar
        s={s}
        label="Save planner"
        note="Saves the timeline, load-in and contacts."
        onSave={() =>
          void s.save({
            dayTimeline: timeline.filter((t) => t.label.trim() || t.time.trim()),
            venueLoadInNotes: loadIn.trim() || null,
            vendorContacts: contacts.filter((c) => c.name.trim() || c.role.trim())
          })
        }
      />
    </div>
  );
}

/** Overview: the one next thing to do, booking progress, and the package. */
export function SchoolOverviewCard({ info, event, balanceCents, tabHref }: { info: SchoolInfo; event: { status: string; package_id?: string | null; contract_status: string; starts_at: string | null; venue?: string | null }; balanceCents: number; tabHref: (t: string) => string }) {
  const next = nextAction({ status: event.status, package_id: info.requestedPackageId, package_snapshot: info.requested, contract_status: event.contract_status, balanceCents, startsAt: event.starts_at });
  const tab = next.tab === "music" ? "songs" : next.tab;
  const blockedForMe = (next.key === "sign" || next.key === "pay") && !info.canSignPay;
  return (
    <GlassCard neon className="flex flex-col gap-4" data-tour="school-next-action">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[2.5px] text-muted">Next step</p>
          <p className="mt-1 font-display text-2xl font-light">{next.label}</p>
          {blockedForMe && <p className="mt-1 text-sm text-muted">A staff member allowed to sign and pay for your school needs to do this. Ask Digital Crate DJs to add them if no one can.</p>}
          {next.key === "wait_quote" && <p className="mt-1 text-sm text-muted">We&apos;re checking availability for your date and will send your quote here.</p>}
        </div>
        {next.key !== "done" && next.key !== "wait_quote" && !blockedForMe && (
          <Link href={tabHref(tab)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 text-sm font-semibold text-[#1a140b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2">
            {next.key === "package" ? "Choose a package" : next.key === "sign" ? "Review & sign" : next.key === "pay" ? "Pay now" : "Open the plan"} <ArrowRight size={15} aria-hidden />
          </Link>
        )}
      </div>
      <SchoolProgress steps={info.progress} />
      {info.requested?.name && (
        <p className="text-sm">
          Package: <span className="font-semibold">{info.requested.name}</span>
          {info.requested.price != null && <span className="text-muted"> · {priceText({ pricing_type: info.requested.pricing_type, price: info.requested.price })}</span>}
        </p>
      )}
    </GlassCard>
  );
}
