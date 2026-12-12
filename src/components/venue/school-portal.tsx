"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  Check,
  Copy,
  CreditCard,
  Eye,
  FileSignature,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Music2,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  X
} from "lucide-react";
import { Logo } from "@/components/site/logo";
import { VenueBanner } from "./venue-banner";
import { C, DateTile, Dialog, Empty, FOCUS_RING, MetricCard, Portrait, Section } from "./venue-dashboard";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { SCHOOL_DANCE_TYPES, textOn, type BrandColors, type MusicRules } from "@/lib/venue/kinds";
import type { CoverFocus } from "@/lib/venue/types";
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
  dj: { name: string; photoUrl: string | null; bio: string | null } | null;
  packageName?: string | null;
  /** Live QR requests: a confirmed package that includes them. */
  liveRequests?: boolean;
  nextAction?: { key: string; label: string; tab: string };
}

export interface SchoolData {
  preview: boolean;
  today: string;
  venues: { id: string; name: string }[];
  venue: {
    id: string;
    name: string;
    logoUrl: string | null;
    coverUrl: string | null;
    coverFocus: CoverFocus;
    city: string | null;
    contact: { name: string | null; email: string | null; phone: string | null };
    colors: BrandColors;
    musicRules: MusicRules;
    /** A test school: staff can work it from the preview. */
    isTest?: boolean;
  };
  upcoming: SchoolDance[];
  past: SchoolDance[];
}

const TZ = "America/Chicago";
/** Used until the school uploads its own banner (Admin → the school's venue page → Branding). */
const SCHOOL_BANNER = "/brand/school-cards/school-banner.webp";
const SCHOOL_BANNER_FOCUS: CoverFocus = { desktop: { x: 70, y: 50 }, mobile: { x: 82, y: 50 } };
const NAV = [
  { id: "overview", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { id: "dances", label: "Dances", short: "Dances", icon: CalendarDays },
  { id: "lineup", label: "Your DJs", short: "DJs", icon: Headphones },
  { id: "payments", label: "Contracts & Pay", short: "Pay", icon: CreditCard },
  { id: "rules", label: "Music Rules", short: "Rules", icon: ShieldCheck },
  { id: "season", label: "Dance Season", short: "Season", icon: GraduationCap },
  { id: "messages", label: "Messages", short: "Messages", icon: MessageSquare }
];

/** The school year's usual dances, and when schools usually hold them. */
const SEASON = [
  { name: "Back to School Dance", months: [8, 9], when: "August – September" },
  { name: "Homecoming", months: [9, 10], when: "September – October" },
  { name: "Winter Formal", months: [12, 1, 2], when: "December – February" },
  { name: "Sadie Hawkins", months: [2, 3], when: "February – March" },
  { name: "Prom", months: [4, 5], when: "April – May" },
  { name: "Graduation Party", months: [5, 6], when: "May – June" }
];

const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 });
const localDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) : "");
const fmtLong = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "Date to be set");
const danceKind = (d: SchoolDance) => d.eventType?.replace(/^School Dance · /, "") || "Dance";
const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

const CONTRACT: Record<string, [string, string]> = {
  none: ["Contract coming", "bg-white/5 text-[#b3aa9a] border-white/15"],
  draft: ["Contract coming", "bg-white/5 text-[#b3aa9a] border-white/15"],
  sent: ["Ready to sign", "bg-[#d79a32]/15 text-[#f4c56e] border-[#d79a32]/45"],
  signed: ["Signed", "bg-[#4f9b73]/15 text-[#8fdcb0] border-[#4f9b73]/45"],
  void: ["Cancelled", "bg-[#c85b52]/15 text-[#ee9a93] border-[#c85b52]/45"]
};

function Pill({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium", cls)}>{children}</span>;
}

/** Of the school's two colors, the one that reads best on the portal's dark background (gold if neither does). */
function accentOnDark(c: BrandColors) {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const best = [c.accent, c.primary].sort((a, b) => lum(b) - lum(a))[0];
  return lum(best) >= 0.18 ? best : "#e5b647";
}

/**
 * The School portal: the bar portal's layout and look, with everything a
 * school needs. Its dances (DJ, contract, balance), Contract & pay for each
 * (the client portal), the student request link and QR code, the school's
 * music rules, the dance season and Request a date. The school's logo,
 * banner and colors run through it.
 */
export function SchoolPortal({ data, onReload }: { data: SchoolData; onReload: () => void }) {
  const router = useRouter();
  const { venue, preview } = data;
  const accent = accentOnDark(venue.colors);
  const onAccent = textOn(accent);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [requestFor, setRequestFor] = useState<{ danceType?: string } | null>(null);
  const [qrFor, setQrFor] = useState<SchoolDance | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [djOpen, setDjOpen] = useState<SchoolDance["dj"] | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [menuOpen]);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/venue/login");
    router.refresh();
  }

  const toSign = data.upcoming.filter((d) => d.contractStatus === "sent");
  const balanceCents = data.upcoming.reduce((n, d) => n + d.balanceCents, 0);
  const lineup = useMemo(() => {
    const m = new Map<string, { dj: NonNullable<SchoolDance["dj"]>; dances: SchoolDance[] }>();
    for (const d of data.upcoming) if (d.dj) m.set(d.dj.name, { dj: d.dj, dances: [...(m.get(d.dj.name)?.dances ?? []), d] });
    return [...m.values()];
  }, [data.upcoming]);
  const visible = showAll ? data.upcoming : data.upcoming.slice(0, 4);
  const month = Number(data.today.slice(5, 7));
  // "Booked" only once the contract is signed and money is in (or it's paid in full), not because of the status alone.
  const lockedIn = (d: SchoolDance) => d.contractStatus === "signed" && (d.paidCents > 0 || (d.totalCents > 0 && d.balanceCents <= 0));
  const kindsWith = (booked: boolean) => new Set(data.upcoming.filter((d) => lockedIn(d) === booked).map((d) => danceKind(d).toLowerCase()));
  const bookedKinds = kindsWith(true);
  const requestedKinds = kindsWith(false);

  const accentText = { color: accent };
  const accentBtn = { background: accent, color: onAccent };

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-[#0b0b0b] text-[#efe7d8]">
      {venue.coverUrl && (
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div
            className="absolute inset-[-8%] scale-110 opacity-70 blur-[48px] saturate-[1.25]"
            style={{ backgroundImage: `url(${JSON.stringify(venue.coverUrl)})`, backgroundSize: "cover", backgroundPosition: `${venue.coverFocus.desktop.x}% ${venue.coverFocus.desktop.y}%` }}
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_10%,rgba(11,11,11,0.15)_0%,rgba(11,11,11,0.55)_55%,rgba(11,11,11,0.85)_100%)]" />
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-[#c99428]/15 bg-[#0e0e0e]/80 px-3 py-5 backdrop-blur-md lg:flex">
        <div className="flex items-center gap-2 px-2">
          {venue.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the school's logo
            <img src={venue.logoUrl} alt="" className="h-[30px] w-[30px] rounded-full bg-white object-contain p-0.5" />
          ) : (
            <Logo variant="icon" brand="crates-djs" size={30} />
          )}
          <div className="leading-tight">
            <p className="text-[13px] font-semibold">Digital Crate DJs</p>
            <p className="text-[10px] uppercase tracking-[0.18em]" style={accentText}>
              School Partner
            </p>
          </div>
        </div>
        <nav className="mt-8 flex flex-col gap-1" aria-label="School portal">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} className={cn("flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-sm text-[#cfc6b6] hover:bg-white/5 hover:text-[#f6efe2]", FOCUS_RING)}>
              <n.icon size={16} style={accentText} /> {n.label}
            </a>
          ))}
        </nav>
        {venue.contact.name && (
          <div className="mt-auto rounded-[12px] border border-[#c99428]/20 bg-[#141414] p-3 text-xs">
            <p className={C.eyebrow} style={accentText}>
              Your DCDJs contact
            </p>
            <p className="mt-1.5 text-sm">{venue.contact.name}</p>
            {venue.contact.phone && <a href={`tel:${venue.contact.phone}`} className={cn("mt-1 block hover:text-[#f6efe2]", C.muted)}>{venue.contact.phone}</a>}
            {venue.contact.email && <a href={`mailto:${venue.contact.email}`} className={cn("block truncate hover:text-[#f6efe2]", C.muted)}>{venue.contact.email}</a>}
          </div>
        )}
      </aside>

      <div className="pb-24 lg:pb-8 lg:pl-56">
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b border-[#c99428]/15 bg-[#0b0b0b]/75 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1400px] items-center gap-2 px-4 py-2 sm:gap-3 lg:px-6">
            <span className="lg:hidden">
              <Logo variant="icon" brand="crates-djs" size={28} />
            </span>
            {data.venues.length > 1 ? (
              <select
                aria-label="School"
                value={venue.id}
                onChange={(e) => router.replace(`/venue?venue=${e.target.value}`)}
                className="min-h-11 min-w-0 max-w-[180px] truncate rounded-[10px] border border-[#c99428]/30 bg-[#141414] px-2.5 text-sm sm:max-w-[260px]"
              >
                {data.venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="min-w-0 truncate text-sm font-medium">{venue.name}</span>
            )}
            <span className="flex-1" />
            <a href="#messages" aria-label="Messages" className={cn("grid h-11 w-11 place-items-center rounded-full hover:bg-white/5", FOCUS_RING)}>
              <Bell size={17} />
            </a>
            <div className="relative" ref={menuRef}>
              <button aria-label="Account menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className={cn("grid h-11 w-11 place-items-center rounded-full", FOCUS_RING)}>
                <span className="grid h-8 w-8 place-items-center rounded-full border border-[#c99428]/40 bg-[#1d1a14] text-[11px] font-semibold" style={accentText}>
                  {venue.name.slice(0, 1)}
                </span>
              </button>
              {menuOpen && (
                <div className={cn(C.card, "absolute right-0 top-12 z-30 w-48 p-1.5 text-sm")} role="menu">
                  <button role="menuitem" onClick={signOut} className="flex min-h-11 w-full items-center gap-2 rounded-[8px] px-3 text-left hover:bg-white/5">
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-4 lg:gap-5 lg:px-6">
          {preview && venue.isTest && (
            <p className="flex items-center gap-2 rounded-[12px] border border-[#b42318]/50 bg-[#b42318]/15 px-4 py-2 text-sm text-[#ffd9d4]" data-tour="school-test-banner">
              <b className="rounded bg-[#b42318] px-1.5 text-[10px] tracking-wide text-white">TEST</b> Test school: you&apos;re acting as its advisor. Requests here make TEST projects that never email, charge or sync.
            </p>
          )}
          {preview && !venue.isTest && (
            <p className="flex items-center gap-2 rounded-[10px] border border-[#4c86ff]/40 bg-[#4c86ff]/10 px-3 py-2 text-xs text-[#b9d0ff]">
              <Eye size={14} /> Admin preview: this is what the school&apos;s staff see. Read-only.
            </p>
          )}

          <div id="overview" className="scroll-mt-20">
            <VenueBanner
              name={venue.name}
              subtitle={venue.city}
              logoUrl={venue.logoUrl}
              coverUrl={venue.coverUrl ?? SCHOOL_BANNER}
              focus={venue.coverUrl ? venue.coverFocus : SCHOOL_BANNER_FOCUS}
              label="School Partner"
              labelColor={accent}
            />
          </div>

          {data.upcoming[0] && (
            <div className={cn(C.card, "flex flex-col gap-3 p-4 sm:flex-row sm:items-center")} data-tour="school-next-event">
              {data.upcoming[0].startsAt && <DateTile iso={localDay(data.upcoming[0].startsAt)} />}
              <div className="min-w-0 flex-1">
                <p className={C.eyebrow} style={accentText}>
                  Next dance
                </p>
                <p className="truncate text-[17px] font-medium text-[#f6efe2]">{data.upcoming[0].title}</p>
                <p className={cn("text-sm", C.muted)}>
                  Next step: <span className="text-[#f6efe2]">{data.upcoming[0].nextAction?.label ?? "Open the event"}</span>
                </p>
              </div>
              <Link href={danceHref(data.upcoming[0])} className={cn("inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold", FOCUS_RING)} style={accentBtn}>
                Open event
              </Link>
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-[14px] border border-[#c99428]/35 bg-gradient-to-r from-[#c99428]/[0.14] to-black/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium text-[#f6efe2]">
                <GraduationCap size={16} className="shrink-0" style={accentText} aria-hidden /> Planning your next dance?
              </p>
              <p className={cn("mt-0.5 text-xs", C.muted)}>Pick the date and the dance. Popular dates book up early; DCDJs confirms based on DJ availability.</p>
            </div>
            <button type="button" onClick={() => setRequestFor({})} className={cn("inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold", FOCUS_RING)} style={accentBtn} data-tour="school-request-date">
              <Plus size={16} aria-hidden /> Request a date
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard image="/brand/school-cards/upcoming-dances.webp" icon={CalendarDays} value={data.upcoming.length} title="Upcoming dances" action="View dances" onClick={() => scrollToId("dances")} />
            <MetricCard image="/brand/school-cards/your-djs.webp" icon={Headphones} value={lineup.length} title="Your DJs" action="Meet your DJs" onClick={() => scrollToId("lineup")} />
            <MetricCard image="/brand/school-cards/contracts-to-sign.webp" icon={FileSignature} value={toSign.length} title="Contracts to sign" action="Review contracts" onClick={() => scrollToId("payments")} />
            <MetricCard image="/brand/school-cards/balance-due.webp" icon={CreditCard} value={balanceCents ? money(balanceCents) : "$0"} title="Balance due" action="Contracts & payments" onClick={() => scrollToId("payments")} />
          </div>

          <div className="grid grid-cols-1 gap-4 [grid-template-areas:'dances'_'rules'_'lineup'_'payments'] lg:gap-5 xl:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] xl:[grid-template-areas:'dances_rules'_'lineup_rules'_'payments_rules']">
            <Section
              id="dances"
              title="Upcoming dances"
              className="[grid-area:dances]"
              action={
                data.upcoming.length > 4 ? (
                  <button className={C.link} style={accentText} onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                    {showAll ? "Show fewer" : `View all (${data.upcoming.length})`}
                  </button>
                ) : undefined
              }
            >
              {visible.length ? (
                <ul className="flex flex-col gap-2" data-tour="school-dances">
                  {visible.map((d) => (
                    <DanceRow key={d.id} d={d} accent={accent} onQr={() => setQrFor(d)} onDj={() => d.dj && setDjOpen(d.dj)} />
                  ))}
                </ul>
              ) : (
                <Empty
                  icon={CalendarDays}
                  title="No dances booked yet"
                  body="Your booked dances will show here with the DJ, contract and balance."
                  action={
                    <button className={C.link} style={accentText} onClick={() => setRequestFor({})}>
                      <CalendarPlus size={14} /> Request a date
                    </button>
                  }
                />
              )}
            </Section>

            <Section id="rules" title="Music rules" className="self-start [grid-area:rules] xl:sticky xl:top-20">
              <RulesEditor venueId={venue.id} preview={preview} rules={venue.musicRules} accent={accent} />
            </Section>

            <Section id="lineup" title="Your DJs" className="[grid-area:lineup]">
              {lineup.length ? (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {lineup.map(({ dj, dances }) => (
                    <li key={dj.name}>
                      <button type="button" onClick={() => setDjOpen(dj)} className={cn("flex w-full items-center gap-3 rounded-[12px] border border-white/[0.06] bg-black/20 p-3 text-left hover:border-[#c99428]/40", FOCUS_RING)}>
                        <Portrait name={dj.name} url={dj.photoUrl} size={64} />
                        <span className="min-w-0">
                          <span className="block truncate font-display text-lg leading-tight">{dj.name}</span>
                          <span className={cn("block text-xs", C.muted)}>
                            {dances.map((d) => danceKind(d)).join(", ")}
                          </span>
                          <span className="mt-1 block text-xs" style={accentText}>
                            View profile
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon={Headphones} title="Your DJs are coming" body="Once a DJ is assigned to a dance, you'll meet them here." />
              )}
            </Section>

            <Section id="payments" title="Contracts & payments" className="[grid-area:payments]">
              {data.upcoming.length ? (
                <ul className="flex flex-col divide-y divide-white/5">
                  {data.upcoming.map((d) => {
                    const [label, cls] = CONTRACT[d.contractStatus] ?? CONTRACT.none;
                    return (
                      <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                          <p className="truncate text-sm">{d.title}</p>
                          <p className={cn("text-[11px]", C.muted)}>
                            {d.totalCents ? `${money(d.paidCents)} paid of ${money(d.totalCents)}` : "Price to be confirmed"}
                          </p>
                        </div>
                        <Pill cls={cls}>{label}</Pill>
                        {d.totalCents > 0 && <Pill cls={d.balanceCents ? "bg-white/5 text-[#efe7d8] border-white/15" : CONTRACT.signed[1]}>{d.balanceCents ? `${money(d.balanceCents)} due` : "Paid"}</Pill>}
                        <Link href={`/portal/events/${d.id}`} className={cn(C.link, "border border-[#c99428]/35")} style={accentText}>
                          {d.contractStatus === "sent" ? "Sign" : d.balanceCents ? "Pay" : "Open"}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={cn("text-xs", C.muted)}>Contracts and invoices for your dances will be here.</p>
              )}
              <p className={cn("mt-2 text-[11px]", C.muted)}>Your business office can sign and pay here too, from their own login.</p>
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5 xl:grid-cols-3">
            <Section id="season" title="Dance season">
              <ul className="flex flex-col divide-y divide-white/5">
                {SEASON.map((s) => {
                  const booked = bookedKinds.has(s.name.toLowerCase());
                  const soon = s.months.includes(month) || s.months.includes((month % 12) + 1);
                  return (
                    <li key={s.name} className="flex items-center gap-3 py-2.5">
                      <GraduationCap size={18} className="shrink-0" style={accentText} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{s.name}</p>
                        <p className={cn("text-[11px]", C.muted)}>
                          Usually {s.when}
                          {soon && !booked ? " · coming up" : ""}
                        </p>
                      </div>
                      {booked ? (
                        <Pill cls={CONTRACT.signed[1]}>Booked</Pill>
                      ) : requestedKinds.has(s.name.toLowerCase()) ? (
                        <Pill cls="bg-[#d79a32]/15 text-[#f4c56e] border-[#d79a32]/45">Requested</Pill>
                      ) : (
                        <button type="button" onClick={() => setRequestFor({ danceType: s.name })} className={cn(C.link, "shrink-0 border border-[#c99428]/35")} style={accentText} aria-label={`Request a date for ${s.name}`}>
                          Request
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className={cn("mt-2 text-[11px]", C.muted)}>Homecoming and prom dates book up first. Requests aren&apos;t a guarantee; DCDJs confirms based on DJ availability.</p>
            </Section>

            <Section id="messages" title="Messages">
              <Empty
                icon={MessageSquare}
                title="Messages about each dance"
                body="Open a dance's Contract & pay to message your DJ and the office about it. Anything else, email your DCDJs contact."
                action={
                  venue.contact.email ? (
                    <a className={C.link} style={accentText} href={`mailto:${venue.contact.email}`}>
                      <Mail size={14} /> Email your DCDJs contact
                    </a>
                  ) : undefined
                }
              />
            </Section>

            <Section title="Past dances" className="md:col-span-2 xl:col-span-1">
              {data.past.length ? (
                <ul className="flex flex-col gap-2">
                  {data.past.slice(0, 8).map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 rounded-[10px] border border-white/5 bg-black/20 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm">{d.title}</p>
                        <p className={cn("text-[11px]", C.muted)}>{fmtLong(d.startsAt)}</p>
                      </div>
                      <Link href={`/portal/events/${d.id}`} className="shrink-0 text-xs" style={accentText}>
                        Receipts
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn("text-xs", C.muted)}>Your past dances will be listed here, with their contracts and receipts.</p>
              )}
              {(venue.contact.name || venue.contact.phone || venue.contact.email) && (
                <div className="mt-4 border-t border-white/5 pt-3 lg:hidden">
                  <p className={C.eyebrow} style={accentText}>
                    Your DCDJs contact
                  </p>
                  <p className="mt-1 text-sm">{venue.contact.name}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {venue.contact.phone && (
                      <a href={`tel:${venue.contact.phone}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#c99428]/30 px-4 text-xs">
                        <Phone size={12} /> Call
                      </a>
                    )}
                    {venue.contact.email && (
                      <a href={`mailto:${venue.contact.email}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#c99428]/30 px-4 text-xs">
                        <Mail size={12} /> Email
                      </a>
                    )}
                  </div>
                </div>
              )}
            </Section>
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-[#c99428]/20 bg-[#0e0e0e]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="School portal">
        {NAV.map((n) => (
          <a key={n.id} href={`#${n.id}`} className="flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] text-[#cfc6b6]">
            <n.icon size={18} style={accentText} />
            {n.short}
          </a>
        ))}
      </nav>

      {requestFor && <RequestDateDialog venueId={venue.id} preview={preview && !venue.isTest} today={data.today} startType={requestFor.danceType} accent={accent} onClose={() => setRequestFor(null)} onDone={onReload} />}
      {qrFor && <RequestLinkDialog dance={qrFor} accent={accent} onClose={() => setQrFor(null)} />}
      {djOpen && (
        <Dialog label={djOpen.name} onClose={() => setDjOpen(null)}>
          <div className="flex items-center justify-between gap-2">
            <p className={C.eyebrow} style={accentText}>
              Your DJ
            </p>
            <button onClick={() => setDjOpen(null)} aria-label="Close" className={cn("grid h-11 w-11 place-items-center rounded-full hover:bg-white/5", FOCUS_RING)}>
              <X size={16} />
            </button>
          </div>
          <div className="flex flex-col items-center gap-3 text-center">
            <Portrait name={djOpen.name} url={djOpen.photoUrl} size={140} />
            <p className="font-display text-2xl">{djOpen.name}</p>
            {djOpen.bio && <p className={cn("whitespace-pre-wrap text-sm", C.muted)}>{djOpen.bio}</p>}
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** The dance's event page, opened on the tab its next step lives on. */
function danceHref(d: SchoolDance) {
  const t = d.nextAction?.tab;
  const tab = t === "music" ? "songs" : t && t !== "overview" ? t : null;
  return `/portal/events/${d.id}${tab ? `?tab=${tab}` : ""}`;
}

function DanceRow({ d, accent, onQr, onDj }: { d: SchoolDance; accent: string; onQr: () => void; onDj: () => void }) {
  const [label, cls] = CONTRACT[d.contractStatus] ?? CONTRACT.none;
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-[12px] border border-white/[0.06] bg-black/20 p-3 sm:flex-nowrap sm:gap-4">
      {d.startsAt ? <DateTile iso={localDay(d.startsAt)} /> : <div className="w-14 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: accent }}>
          {danceKind(d)}
        </p>
        <p className="truncate text-[15px] font-medium text-[#f6efe2]">{d.title}</p>
        <p className={cn("text-xs", C.muted)}>
          {d.startsAt ? `${fmtTime(d.startsAt)}${d.endsAt ? ` – ${fmtTime(d.endsAt)}` : ""}` : "Time to be confirmed"}
          {d.guests ? ` · about ${d.guests} students` : ""}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {d.status === "inquiry" ? <Pill cls="bg-[#d79a32]/15 text-[#f4c56e] border-[#d79a32]/45">Requested</Pill> : <Pill cls={cls}>{label}</Pill>}
          {d.packageName && <Pill cls="bg-white/5 text-[#efe7d8] border-white/15">{d.packageName}</Pill>}
          {d.totalCents > 0 && <Pill cls={d.balanceCents ? "bg-white/5 text-[#efe7d8] border-white/15" : CONTRACT.signed[1]}>{d.balanceCents ? `${money(d.balanceCents)} due` : "Paid in full"}</Pill>}
        </div>
      </div>
      {d.dj && (
        <button type="button" onClick={onDj} className={cn("hidden shrink-0 flex-col items-center gap-1 sm:flex", FOCUS_RING)} aria-label={`About ${d.dj.name}`}>
          <Portrait name={d.dj.name} url={d.dj.photoUrl} size={56} ring={false} />
          <span className="max-w-[84px] truncate text-[11px] text-[#cfc6b6]">{d.dj.name}</span>
        </button>
      )}
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-col">
        <Link href={danceHref(d)} className={cn("inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold", FOCUS_RING)} style={{ background: accent, color: textOn(accent) }} data-tour="school-dance-open">
          <FileSignature size={14} aria-hidden /> {d.nextAction && d.nextAction.key !== "done" && d.nextAction.key !== "wait_quote" ? d.nextAction.label : "Open event"}
        </Link>
        {d.liveRequests !== false && (
          <button type="button" onClick={onQr} className={cn("inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-[#c99428]/35 px-4 text-xs", FOCUS_RING)} data-tour="school-dance-requests">
            <QrCode size={14} aria-hidden /> Student requests
          </button>
        )}
      </div>
    </li>
  );
}

const fieldCls = "w-full rounded-[10px] border border-[#c99428]/30 bg-[#0e0e0e] px-3 py-2.5 text-base text-[#efe7d8] sm:text-sm focus:border-[#e5b647] focus:outline-none disabled:opacity-60";
const labelCls = "mb-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#b3aa9a]";

function DialogHead({ title, onClose, accent }: { title: string; onClose: () => void; accent: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className={C.eyebrow} style={{ color: accent }}>
        {title}
      </p>
      <button onClick={onClose} aria-label="Close" className={cn("grid h-11 w-11 place-items-center rounded-full hover:bg-white/5", FOCUS_RING)}>
        <X size={16} />
      </button>
    </div>
  );
}

function RequestDateDialog({ venueId, preview, today, startType, accent, onClose, onDone }: { venueId: string; preview: boolean; today: string; startType?: string; accent: string; onClose: () => void; onDone: () => void }) {
  const [danceType, setDanceType] = useState(startType && SCHOOL_DANCE_TYPES.includes(startType) ? startType : SCHOOL_DANCE_TYPES[0]);
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState("");
  const [notes, setNotes] = useState("");
  const [room, setRoom] = useState("");
  const [phone, setPhone] = useState("");
  const [needPhone, setNeedPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/venue/school/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venueId, danceType, date, guests: guests ? Number(guests) : undefined, notes, phone, room: room.trim() || undefined })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.needPhone) setNeedPhone(true);
        throw new Error(j.error || "Couldn't send the request.");
      }
      setMsg({ ok: true, text: "Sent. Digital Crate DJs will confirm the date with you; it shows under Upcoming dances meanwhile." });
      onDone();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't send the request." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog label="Request a date" onClose={onClose}>
      <DialogHead title="Request a date" onClose={onClose} accent={accent} />
      {msg?.ok ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
          <Check size={28} style={{ color: accent }} />
          <p className="text-sm">{msg.text}</p>
          <button onClick={onClose} className={cn(C.link, "border border-[#c99428]/35")} style={{ color: accent }}>
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="block">
            <span className={labelCls}>Dance</span>
            <select className={fieldCls} value={danceType} onChange={(e) => setDanceType(e.target.value)} data-autofocus>
              {SCHOOL_DANCE_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>Date</span>
              <input type="date" required min={today} className={fieldCls} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block">
              <span className={labelCls}>About how many students</span>
              <input type="number" min={1} max={20000} className={fieldCls} value={guests} onChange={(e) => setGuests(e.target.value)} />
            </label>
          </div>
          {needPhone && (
            <label className="block">
              <span className={labelCls}>Your phone number</span>
              <input type="tel" required className={fieldCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(000) 000-0000" />
            </label>
          )}
          <label className="block">
            <span className={labelCls}>Anything we should know</span>
            <textarea rows={3} className={fieldCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Times, theme, budget approval…" maxLength={1000} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className={C.muted}>Room or space (optional)</span>
            <input className={fieldCls} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="e.g. Main Gym" maxLength={80} />
          </label>
          <button type="submit" disabled={busy || preview || !date} className={cn("min-h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-50", FOCUS_RING)} style={{ background: accent, color: textOn(accent) }}>
            {busy ? "Sending…" : preview ? "Preview: read-only" : "Send request"}
          </button>
          {msg && !msg.ok && (
            <p className="text-sm text-[#ee9a93]" role="alert">
              {msg.text}
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}

function RequestLinkDialog({ dance, accent, onClose }: { dance: SchoolDance; accent: string; onClose: () => void }) {
  const link = `${typeof window !== "undefined" ? window.location.origin : "https://www.cratesdjs.com"}/dance?code=${encodeURIComponent(dance.eventCode)}`;
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(link, { width: 640, margin: 1 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);
  return (
    <Dialog label="Student song requests" onClose={onClose}>
      <DialogHead title="Student song requests" onClose={onClose} accent={accent} />
      <p className="text-sm font-medium">{dance.title}</p>
      <p className={cn("mt-1 text-sm", C.muted)}>Share this link or put the code on posters and in the announcements. Students search for a song (no Spotify account needed) and request it for the DJ, and your music rules are applied to every request.</p>
      <p className={cn("mt-2 text-sm", C.muted)}>
        Dance code: <b className="font-mono tracking-[0.12em] text-[#efe7d8]">{dance.eventCode}</b>
      </p>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element -- generated QR code
        <img src={qr} alt={`QR code for ${link}`} className="mx-auto mt-4 h-56 w-56 rounded-[10px] bg-white p-2" />
      )}
      <div className="mt-4 flex items-center gap-2 rounded-[10px] border border-[#c99428]/30 p-2">
        <span className="min-w-0 flex-1 truncate text-sm">{link}</span>
        <button
          type="button"
          className={cn("inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold", FOCUS_RING)}
          style={{ background: accent, color: textOn(accent) }}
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
        <a href={qr} download={`${dance.eventCode}-requests-qr.png`} className={cn(C.link, "mt-2")} style={{ color: accent }}>
          Download the code as an image
        </a>
      )}
    </Dialog>
  );
}

function RulesEditor({ venueId, preview, rules, accent }: { venueId: string; preview: boolean; rules: MusicRules; accent: string }) {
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
    <div className="flex flex-col gap-3" data-tour="school-music-rules">
      <p className={cn("text-xs", C.muted)}>Your DJ follows these, and student requests that break them are turned away.</p>
      <label className="flex items-center gap-3 text-sm">
        <ToggleSwitch checked={r.cleanOnly} onChange={(v) => setR({ ...r, cleanOnly: v })} label="Clean versions only" disabled={preview} />
        <span>
          <span className="block font-medium text-[#f6efe2]">Clean versions only</span>
          <span className={cn("block text-[11px]", C.muted)}>Explicit songs can&apos;t be requested; the DJ plays clean edits.</span>
        </span>
      </label>
      <label className="block">
        <span className={labelCls}>Artists not allowed, one per line</span>
        <textarea rows={3} className={fieldCls} value={artists} onChange={(e) => setArtists(e.target.value)} disabled={preview} />
      </label>
      <label className="block">
        <span className={labelCls}>Songs not allowed (Title - Artist)</span>
        <textarea rows={3} className={fieldCls} value={songs} onChange={(e) => setSongs(e.target.value)} disabled={preview} />
      </label>
      <label className="block">
        <span className={labelCls}>Other rules for the DJ</span>
        <textarea rows={2} className={fieldCls} value={r.note} onChange={(e) => setR({ ...r, note: e.target.value })} disabled={preview} maxLength={600} placeholder="e.g. No songs that mention drugs or violence" />
      </label>
      <button type="button" onClick={() => void save()} disabled={busy || preview} className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-50", FOCUS_RING)} style={{ background: accent, color: textOn(accent) }}>
        <Music2 size={15} aria-hidden />
        {busy ? "Saving…" : preview ? "Preview: read-only" : "Save music rules"}
      </button>
      {msg && (
        <p className={cn("text-xs", msg.ok ? "text-[#8fdcb0]" : "text-[#ee9a93]")} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
