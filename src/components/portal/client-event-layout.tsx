"use client";

import Link from "next/link";
import { ArrowRight, CalendarCheck, CalendarDays, Check, Clock, Hourglass, Lock, MapPin, MessageCircle } from "lucide-react";
import { mergeHeroSettings, type HeroSettings } from "@/lib/hero-settings";
import { computeCountdown } from "@/lib/portal-countdown";
import type { Journey } from "@/lib/portal-journey";
import { cn } from "@/lib/utils";

/**
 * Banner size and spacing shared by the client event page and admin Project
 * Detail: a fixed 685:320 photo (never stretched by a long title), beside the
 * details column, 24px apart.
 */
export const HEADER_GRID = "grid gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:items-center";
export const BANNER_BOX = "relative aspect-[685/320] w-full overflow-hidden rounded-[16px] border border-border bg-panel bg-cover shadow-[var(--shadow-card)]";

/**
 * The client portal's event header, laid out like Project Detail on the
 * admin side: the banner photo on the left, the event's name, date, time,
 * venue and three key facts on the right.
 */
export function ClientEventHeader({
  photo,
  uploaded,
  heroSettings,
  eyebrow,
  title,
  startsAt,
  endsAt,
  timezone,
  venueName,
  stats,
  messageHref,
  dateConfirmed
}: {
  photo: string;
  /** The photo is the event's own upload (use its saved crop). */
  uploaded: boolean;
  heroSettings: Partial<HeroSettings> | null;
  eyebrow: string;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string | null;
  venueName: string | null;
  stats: { label: string; value: string }[];
  messageHref: string;
  /** The date stays "Requested" until the booking is confirmed. */
  /** true = locked in (contract signed and deposit in); "held" = the office confirmed the date but it isn't locked in yet. */
  dateConfirmed?: boolean | "held";
}) {
  const s = mergeHeroSettings(heroSettings);
  const tz = timezone ?? undefined;
  const countdown = computeCountdown(startsAt, timezone);
  const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  return (
    <header className={HEADER_GRID} data-tour="portal-header">
      <div
        className={BANNER_BOX}
        style={{ backgroundImage: `url(${JSON.stringify(photo)})`, backgroundPosition: uploaded ? `${s.xPosition}% ${s.yPosition}%` : "50% 50%", backgroundSize: uploaded && s.zoom > 100 ? `${s.zoom}%` : "cover" }}
        role="img"
        aria-label=""
      />
      <div className="flex flex-col justify-center lg:px-2">
        <p className="text-[11px] font-semibold uppercase tracking-[3px] text-gold">{eyebrow}</p>
        <h1 className="mt-2 font-display text-4xl leading-[1.08] sm:text-[44px]">{title}</h1>
        <Link href={messageHref} className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full border border-gold/60 px-3 py-1 text-xs font-semibold text-gold hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <MessageCircle size={13} aria-hidden /> Message your DJ
        </Link>
        <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
          <span className="flex items-center gap-2">
            <CalendarDays size={17} strokeWidth={1.6} className="opacity-80" aria-hidden />
            {startsAt ? new Date(startsAt).toLocaleDateString(undefined, { timeZone: tz, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Date to be confirmed"}
            {dateConfirmed !== undefined && (
              <span
                className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", dateConfirmed === true ? "bg-status-approved/15 text-status-approved" : "border border-dashed border-gold text-gold")}
                data-tour="portal-date-status"
              >
                {dateConfirmed === true ? "Confirmed" : dateConfirmed === "held" ? "Date available · not locked in yet" : "Requested · not confirmed yet"}
              </span>
            )}
          </span>
          {startsAt && (
            <span className="flex items-center gap-2">
              <Clock size={17} strokeWidth={1.6} className="opacity-80" aria-hidden />
              {time(startsAt)}
              {endsAt ? ` – ${time(endsAt)}` : ""}
            </span>
          )}
          {venueName && (
            <span className="flex items-center gap-2">
              <MapPin size={17} strokeWidth={1.6} className="opacity-80" aria-hidden /> {venueName}
            </span>
          )}
        </p>
        <div className="mt-5 h-px bg-border" aria-hidden />
        <dl className="mt-4 grid grid-cols-3">
          {stats.map((st, i) => (
            <div key={st.label} className={cn("min-w-0 px-4 first:pl-0", i > 0 && "border-l border-border")}>
              <dt className="text-[10px] font-semibold uppercase tracking-[2.5px] text-muted">{st.label}</dt>
              <dd className="mt-1 font-display text-lg leading-tight sm:truncate sm:text-xl">{st.value}</dd>
            </div>
          ))}
        </dl>
        {countdown && (
          <p className="mt-5 flex items-center gap-2 text-sm text-muted">
            <Hourglass size={16} strokeWidth={1.5} className="text-gold" aria-hidden />
            <span className="font-display text-2xl leading-none text-foreground">{countdown.days === 0 ? "Today" : countdown.days}</span>
            {countdown.days === 0 ? countdown.label : countdown.days === 1 ? "day to go" : "days to go"}
          </p>
        )}
      </div>
    </header>
  );
}

/**
 * The client's progress, laid out like the admin Booking panel but read-only:
 * the steps on a rail, then where things stand and the one next action.
 */
export function ClientJourneyPanel({ journey, actionHref }: { journey: Journey; actionHref: (a: NonNullable<Journey["action"]>) => string }) {
  const index = journey.steps.findIndex((s) => s.key === journey.current);
  const a = journey.action;
  return (
    <section className="rounded-[16px] border border-border bg-panel/95 shadow-[var(--shadow-card)] backdrop-blur-sm" aria-label="Your booking" data-tour="portal-journey">
      <div className="flex flex-col gap-3 px-5 pb-3 pt-4 md:flex-row md:items-start md:gap-6 md:px-6">
        <h2 className="shrink-0 pt-0.5 font-display text-2xl leading-none">Your booking</h2>
        <ol className="relative grid min-w-0 flex-1 pt-1" style={{ gridTemplateColumns: `repeat(${journey.steps.length}, minmax(0, 1fr))` }} aria-label="Booking progress">
          <span aria-hidden className="pointer-events-none absolute top-[13px] h-px bg-[var(--taupe)]" style={{ left: `${50 / journey.steps.length}%`, right: `${50 / journey.steps.length}%` }} />
          {journey.steps.map((s) => (
            <li key={s.key} className="relative flex flex-col items-center gap-2" aria-current={s.state === "current" ? "step" : undefined}>
              <span
                aria-hidden
                className={cn(
                  "flex h-[19px] w-[19px] items-center justify-center rounded-full border text-[10px]",
                  s.state === "done" ? "border-gold bg-gold text-[var(--on-gold,#1a140a)]" : s.state === "current" ? "border-2 border-gold bg-[var(--panel)]" : "border-[var(--taupe)] bg-[var(--panel)]"
                )}
              >
                {s.state === "done" && <Check size={11} strokeWidth={3} />}
              </span>
              <span className={cn("text-center text-[12px] leading-tight sm:text-[13px]", s.state === "current" ? "font-bold text-gold" : s.state === "done" ? "text-foreground" : "text-foreground/60")}>
                {s.label}
                <span className="sr-only">{s.state === "done" ? " (done)" : s.state === "current" ? " (current)" : ""}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mx-5 h-px bg-border md:mx-6" aria-hidden />
      <DateLockRow lock={journey.lock} actionHref={actionHref} />
      <div className="mx-5 h-px bg-border md:mx-6" aria-hidden />
      <div className="flex flex-col gap-4 px-5 py-4 md:flex-row md:items-center md:gap-6 md:px-6" aria-live="polite">
        <div className="shrink-0 md:min-w-[220px]">
          <p className="text-[10px] font-semibold uppercase tracking-[2.5px] text-muted">Next step</p>
          <p className="mt-1 font-display text-[26px] leading-tight">
            {journey.title}
            {index >= 0 && <span className="ml-2 align-middle font-sans text-xs font-normal text-muted">Step {index + 1} of {journey.steps.length}</span>}
          </p>
        </div>
        <div className="hidden w-px self-stretch bg-border md:block" aria-hidden />
        <div className="min-w-0 flex-1 text-sm leading-relaxed text-foreground/90 sm:text-[15px]">
          <p>{journey.now}</p>
          {journey.next && <p className="text-muted">{journey.next}</p>}
        </div>
        {a && (
          <Link
            href={actionHref(a)}
            className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-[12px] px-5 py-3 text-[15px] font-semibold text-[var(--on-gold)] shadow-[0_8px_24px_-10px_var(--gold)] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--panel)] sm:text-base"
            style={{ background: "linear-gradient(160deg, var(--gold-light), var(--gold) 60%)" }}
            data-tour="portal-next-action"
          >
            {a.label} <ArrowRight size={17} aria-hidden />
          </Link>
        )}
      </div>
    </section>
  );
}

/** "Lock in your date": the three things that hold the date, each linked to where it's done. */
function DateLockRow({ lock, actionHref }: { lock: Journey["lock"]; actionHref: (a: NonNullable<Journey["action"]>) => string }) {
  if (lock.locked)
    return (
      <p className="flex items-center gap-2 px-5 py-3 text-sm font-medium text-status-approved md:px-6" data-tour="portal-date-lock">
        <CalendarCheck size={17} aria-hidden /> Your date is locked in.
      </p>
    );
  return (
    <div className="flex flex-col gap-2 px-5 py-3 md:flex-row md:items-center md:gap-4 md:px-6" data-tour="portal-date-lock">
      <p className="flex shrink-0 items-center gap-2 text-sm font-semibold">
        <Lock size={15} className="text-gold" aria-hidden /> To lock in your date:
      </p>
      <ol className="flex flex-wrap gap-2">
        {lock.items.map((it, n) => (
          <li key={it.key}>
            {it.action && !it.done ? (
              <Link
                href={actionHref(it.action)}
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-gold bg-gold/10 px-3 text-sm font-medium hover:bg-gold/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-gold text-[11px]" aria-hidden>{n + 1}</span>
                {it.label} <ArrowRight size={14} aria-hidden />
              </Link>
            ) : (
              <span className={cn("inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm", it.done ? "border-transparent text-foreground" : "border-border text-muted")}>
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border text-[11px]", it.done ? "border-gold bg-gold text-[var(--on-gold)]" : "border-[var(--taupe)]")} aria-hidden>
                  {it.done ? <Check size={11} strokeWidth={3} /> : n + 1}
                </span>
                {it.label}
                <span className="sr-only">{it.done ? " (done)" : " (not yet)"}</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What the school (or client) asked for, as submitted, with where the request stands. */
export function RequestSummary({ items, submittedAt, statusLabel }: { items: { label: string; value: string | null }[]; submittedAt: string | null; statusLabel: string }) {
  const shown = items.filter((i) => i.value);
  return (
    <section className="rounded-[16px] border border-border bg-panel/95 p-5 shadow-[var(--shadow-card)]" aria-labelledby="request-h" data-tour="portal-request-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="request-h" className="font-display text-2xl">What you asked for</h2>
        <p className="text-xs text-muted">{submittedAt ? `Sent ${new Date(submittedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · ` : ""}{statusLabel}</p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        {shown.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-muted">{i.label}</dt>
            <dd className="truncate">{i.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
