"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { CalendarPlus, Check, Copy, FileSignature, Headphones, LogOut, Mail, Music2, Phone, QrCode, ShieldCheck, X } from "lucide-react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { SCHOOL_DANCE_TYPES, textOn, type BrandColors, type MusicRules } from "@/lib/venue/kinds";
import { cn } from "@/lib/utils";

export interface SchoolDance {
  id: string;
  title: string;
  eventCode: string;
  eventType: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: string | null;
  contractStatus: string;
  guests: number | null;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  dj: { name: string; photoUrl: string | null } | null;
}

export interface SchoolData {
  preview: boolean;
  venues: { id: string; name: string }[];
  venue: {
    id: string;
    name: string;
    logoUrl: string | null;
    city: string | null;
    contact: { name: string | null; email: string | null; phone: string | null };
    colors: BrandColors;
    musicRules: MusicRules;
  };
  upcoming: SchoolDance[];
  past: SchoolDance[];
}

const money = (cents: number) => (cents / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }) : "Date to be set";
const inputCls = "w-full rounded-[10px] border border-black/15 bg-white px-3 py-2 text-base text-[#111] sm:text-sm focus:outline-none focus:ring-2";

const CONTRACT: Record<string, string> = { none: "Contract coming", draft: "Contract coming", sent: "Contract ready to sign", signed: "Contract signed", void: "Contract cancelled" };

/**
 * The School portal: what a school's staff (activities director, principal,
 * business office) see when they sign in. Their dances, each one's contract
 * and payments (opened in the client portal), the student request link, the
 * school's music rules, and a form to ask for the next date. Themed in the
 * school's colors and logo.
 */
export function SchoolPortal({ data, onReload }: { data: SchoolData; onReload: () => void }) {
  const router = useRouter();
  const { venue, preview } = data;
  const c = venue.colors;
  const onPrimary = textOn(c.primary);
  const onAccent = textOn(c.accent);
  const [qrFor, setQrFor] = useState<SchoolDance | null>(null);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/venue/login");
  }

  return (
    <div className="min-h-dvh bg-[#f6f5f2] text-[#111]" style={{ ["--school" as string]: c.primary, ["--school-accent" as string]: c.accent }}>
      {preview && (
        <p className="bg-[#fff3cd] px-4 py-2 text-center text-xs text-[#5c4400]" role="status">
          Staff preview: you&apos;re seeing what {venue.name}&apos;s staff see. Changes only work from the school&apos;s own logins.
        </p>
      )}
      <header style={{ background: c.primary, color: onPrimary }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-6 sm:px-6">
          {venue.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the school's uploaded logo
            <img src={venue.logoUrl} alt="" className="h-14 w-14 rounded-full bg-white object-contain p-1.5" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold" style={{ background: c.accent, color: onAccent }}>
              {venue.name.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-[2px] opacity-80">School portal · Digital Crate DJs</p>
            <h1 className="truncate font-display text-3xl leading-tight">{venue.name}</h1>
            {venue.city && <p className="text-sm opacity-80">{venue.city}</p>}
          </div>
          {data.venues.length > 1 && (
            <select
              value={venue.id}
              onChange={(e) => router.replace(`/venue?venue=${e.target.value}`)}
              className="rounded-[10px] border border-white/40 bg-transparent px-2 py-1.5 text-sm"
              aria-label="Switch school"
              style={{ color: onPrimary }}
            >
              {data.venues.map((v) => (
                <option key={v.id} value={v.id} className="text-black">
                  {v.name}
                </option>
              ))}
            </select>
          )}
          {!preview && (
            <button onClick={signOut} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs" style={{ borderColor: onPrimary === "#ffffff" ? "rgba(255,255,255,.5)" : "rgba(0,0,0,.3)" }}>
              <LogOut size={13} aria-hidden /> Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
        <section aria-labelledby="dances-h" data-tour="school-dances">
          <h2 id="dances-h" className="mb-3 text-lg font-semibold">Upcoming dances</h2>
          {data.upcoming.length === 0 ? (
            <p className="rounded-[14px] border border-black/10 bg-white p-5 text-sm text-black/60">No dances booked yet. Use Request a date below to ask for one.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {data.upcoming.map((d) => (
                <DanceCard key={d.id} d={d} colors={c} onQr={() => setQrFor(d)} />
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <RequestDate venueId={venue.id} preview={preview} colors={c} onDone={onReload} />
          <RulesEditor venueId={venue.id} preview={preview} rules={venue.musicRules} colors={c} />
        </div>

        {data.past.length > 0 && (
          <section aria-labelledby="past-h">
            <h2 id="past-h" className="mb-3 text-lg font-semibold">Past dances</h2>
            <ul className="divide-y divide-black/10 rounded-[14px] border border-black/10 bg-white">
              {data.past.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">{d.title}</span> <span className="text-black/60">· {when(d.startsAt)}</span>
                  </span>
                  <Link href={`/portal/events/${d.id}`} className="text-xs font-semibold underline">
                    Contract & receipts
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(venue.contact.name || venue.contact.email || venue.contact.phone) && (
          <section className="rounded-[14px] border border-black/10 bg-white p-5 text-sm">
            <h2 className="font-semibold">Your contact at Digital Crate DJs</h2>
            {venue.contact.name && <p className="mt-1">{venue.contact.name}</p>}
            <div className="mt-2 flex flex-wrap gap-4">
              {venue.contact.email && (
                <a href={`mailto:${venue.contact.email}`} className="inline-flex items-center gap-1.5 underline">
                  <Mail size={14} aria-hidden /> {venue.contact.email}
                </a>
              )}
              {venue.contact.phone && (
                <a href={`tel:${venue.contact.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 underline">
                  <Phone size={14} aria-hidden /> {venue.contact.phone}
                </a>
              )}
            </div>
          </section>
        )}
      </main>

      {qrFor && <RequestLinkDialog dance={qrFor} colors={c} onClose={() => setQrFor(null)} />}
    </div>
  );
}

function DanceCard({ d, colors, onQr }: { d: SchoolDance; colors: BrandColors; onQr: () => void }) {
  const signed = d.contractStatus === "signed";
  const toSign = d.contractStatus === "sent";
  return (
    <article className="flex flex-col gap-3 rounded-[14px] border border-black/10 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-black/60">{d.eventType?.replace(/^School Dance · /, "") || "Dance"}</p>
          <h3 className="text-lg font-semibold leading-tight">{d.title}</h3>
          <p className="text-sm text-black/70">{when(d.startsAt)}</p>
          {d.status === "inquiry" && <p className="mt-1 text-xs font-semibold text-[#8a5a00]">Requested: Digital Crate DJs will confirm the date</p>}
        </div>
        {d.dj && (
          <div className="flex shrink-0 flex-col items-center gap-1 text-center">
            {d.dj.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- DJ photo (centered on the face site-wide)
              <img src={d.dj.photoUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/5">
                <Headphones size={18} aria-hidden />
              </span>
            )}
            <span className="max-w-[90px] truncate text-[11px] text-black/70">{d.dj.name}</span>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className={cn("rounded-full px-2.5 py-1 font-medium", signed ? "bg-[#e3f4e8] text-[#185c2c]" : toSign ? "bg-[#fff1d6] text-[#7a4b00]" : "bg-black/5 text-black/70")}>
          {CONTRACT[d.contractStatus] ?? "Contract"}
        </span>
        {d.totalCents > 0 && (
          <span className={cn("rounded-full px-2.5 py-1 font-medium", d.balanceCents === 0 ? "bg-[#e3f4e8] text-[#185c2c]" : "bg-black/5 text-black/70")}>
            {d.balanceCents === 0 ? "Paid in full" : `${money(d.balanceCents)} due of ${money(d.totalCents)}`}
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <Link href={`/portal/events/${d.id}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold" style={{ background: colors.primary, color: textOn(colors.primary) }} data-tour="school-dance-open">
          <FileSignature size={15} aria-hidden /> {toSign ? "Sign contract" : d.balanceCents > 0 ? "Contract & pay" : "Contract & details"}
        </Link>
        <button type="button" onClick={onQr} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-black/20 px-4 text-sm" data-tour="school-dance-requests">
          <QrCode size={15} aria-hidden /> Student requests
        </button>
      </div>
    </article>
  );
}

function RequestLinkDialog({ dance, colors, onClose }: { dance: SchoolDance; colors: BrandColors; onClose: () => void }) {
  const link = `${typeof window !== "undefined" ? window.location.origin : "https://www.cratesdjs.com"}/r/${dance.eventCode}`;
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(link, { width: 640, margin: 1, color: { dark: "#000000", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="qr-h" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-[18px] bg-white p-5 text-[#111] sm:rounded-[18px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="qr-h" className="text-lg font-semibold">Student song requests</h2>
            <p className="text-sm text-black/60">{dance.title}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-black/5">
            <X size={18} />
          </button>
        </div>
        <p className="mt-3 text-sm">Share this link or put the code on posters and in the announcements. Students request songs for the DJ, and your music rules are applied to every request.</p>
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element -- generated QR code
          <img src={qr} alt={`QR code for ${link}`} className="mx-auto mt-4 h-56 w-56" />
        )}
        <div className="mt-4 flex items-center gap-2 rounded-[10px] border border-black/15 p-2">
          <span className="min-w-0 flex-1 truncate text-sm">{link}</span>
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
            style={{ background: colors.primary, color: textOn(colors.primary) }}
            onClick={() => {
              void navigator.clipboard
                .writeText(link)
                .then(() => setCopied(true))
                .catch(() => setCopied(false));
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {qr && (
          <a href={qr} download={`${dance.eventCode}-requests-qr.png`} className="mt-3 inline-block text-sm underline">
            Download the code as an image
          </a>
        )}
      </div>
    </div>
  );
}

function RequestDate({ venueId, preview, colors, onDone }: { venueId: string; preview: boolean; colors: BrandColors; onDone: () => void }) {
  const [danceType, setDanceType] = useState(SCHOOL_DANCE_TYPES[0]);
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState("");
  const [notes, setNotes] = useState("");
  const [phone, setPhone] = useState("");
  const [needPhone, setNeedPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/venue/school/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venueId, danceType, date, guests: guests ? Number(guests) : undefined, notes, phone })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.needPhone) setNeedPhone(true);
        throw new Error(j.error || "Couldn't send the request.");
      }
      setMsg({ ok: true, text: "Sent. Digital Crate DJs will confirm the date with you; it shows under Upcoming dances meanwhile." });
      setDate("");
      setGuests("");
      setNotes("");
      onDone();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't send the request." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="req-h" className="rounded-[14px] border border-black/10 bg-white p-5" data-tour="school-request-date">
      <h2 id="req-h" className="flex items-center gap-2 text-lg font-semibold">
        <CalendarPlus size={18} aria-hidden /> Request a date
      </h2>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Dance</span>
          <select className={inputCls} value={danceType} onChange={(e) => setDanceType(e.target.value)} style={{ ["--tw-ring-color" as string]: colors.primary }}>
            {SCHOOL_DANCE_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Date</span>
            <input type="date" required min={today} className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">About how many students</span>
            <input type="number" min={1} max={20000} className={inputCls} value={guests} onChange={(e) => setGuests(e.target.value)} />
          </label>
        </div>
        {needPhone && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Your phone number</span>
            <input type="tel" required className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(000) 000-0000" />
          </label>
        )}
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Anything we should know</span>
          <textarea rows={3} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Times, theme, location in the school, budget approval…" maxLength={1000} />
        </label>
        <button type="submit" disabled={busy || preview || !date} className="min-h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-50" style={{ background: colors.accent, color: textOn(colors.accent) }}>
          {busy ? "Sending…" : "Send request"}
        </button>
        {msg && (
          <p className={cn("text-sm", msg.ok ? "text-[#185c2c]" : "text-[#a12a2a]")} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </form>
    </section>
  );
}

function RulesEditor({ venueId, preview, rules, colors }: { venueId: string; preview: boolean; rules: MusicRules; colors: BrandColors }) {
  const [r, setR] = useState(rules);
  const [artists, setArtists] = useState(rules.blockedArtists.join("\n"));
  const [songs, setSongs] = useState(rules.blockedSongs.join("\n"));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/venue/school/rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venueId, musicRules: { ...r, blockedArtists: lines(artists), blockedSongs: lines(songs) } })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Couldn't save.");
      setR(j.musicRules);
      setMsg({ ok: true, text: "Saved. These apply to every student request from now on." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="rules-h" className="rounded-[14px] border border-black/10 bg-white p-5" data-tour="school-music-rules">
      <h2 id="rules-h" className="flex items-center gap-2 text-lg font-semibold">
        <ShieldCheck size={18} aria-hidden /> Music rules
      </h2>
      <p className="mt-1 text-sm text-black/60">Your DJ follows these, and student requests that break them are turned away.</p>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex items-center gap-3 text-sm">
          <ToggleSwitch checked={r.cleanOnly} onChange={(v) => setR({ ...r, cleanOnly: v })} label="Clean versions only" disabled={preview} />
          <span>
            <span className="font-medium">Clean versions only</span>
            <span className="block text-xs text-black/60">Explicit songs can&apos;t be requested; the DJ plays clean edits.</span>
          </span>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Artists not allowed, one per line</span>
          <textarea rows={3} className={inputCls} value={artists} onChange={(e) => setArtists(e.target.value)} disabled={preview} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Songs not allowed, one per line (Title - Artist)</span>
          <textarea rows={3} className={inputCls} value={songs} onChange={(e) => setSongs(e.target.value)} disabled={preview} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-black/60">Other rules for the DJ</span>
          <textarea rows={2} className={inputCls} value={r.note} onChange={(e) => setR({ ...r, note: e.target.value })} disabled={preview} maxLength={600} placeholder="e.g. No songs that mention drugs or violence" />
        </label>
        <button type="button" onClick={() => void save()} disabled={busy || preview} className="min-h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-50" style={{ background: colors.primary, color: textOn(colors.primary) }}>
          <Music2 size={15} className="mr-1 inline" aria-hidden />
          {busy ? "Saving…" : "Save music rules"}
        </button>
        {msg && (
          <p className={cn("text-sm", msg.ok ? "text-[#185c2c]" : "text-[#a12a2a]")} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
    </section>
  );
}
