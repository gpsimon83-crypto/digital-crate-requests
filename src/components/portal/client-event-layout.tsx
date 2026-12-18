"use client";

import type { PlanItem } from "@/lib/portal-planning";
import { useMagnetic } from "@/components/ui/use-magnetic";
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
  welcomeName,
  subtitle,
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
  /** Who we're welcoming ("Andrea"); the headline becomes "Welcome, Andrea". */
  welcomeName?: string | null;
  /** The type of event under the headline ("Your wedding", "Winter Formal · School dance"). */
  subtitle?: string | null;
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
        {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[3px] text-gold">{eyebrow}</p>}
        <h1 className={cn("font-display text-4xl leading-[1.08] sm:text-[44px]", eyebrow && "mt-2")} data-testid="portal-welcome">{welcomeName ? (
            <>
              Welcome, <span className="welcome-name">{welcomeName}</span>
            </>
          ) : (
            title
          )}</h1>
        {(subtitle || welcomeName) && <p className="mt-1.5 font-display text-xl italic text-gold sm:text-2xl" data-testid="portal-subtitle">{subtitle ?? title}</p>}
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
 * The client's one place to look: the next step (with a planning call as
 * the quieter option before the date is secured), then "Reserve your date"
 * (package, agreement, deposit) and "Plan your event", which opens once the
 * date is secured.
 */
export function ClientJourneyPanel({ journey, actionHref, planning, callHref }: { journey: Journey; actionHref: (a: NonNullable<Journey["action"]>) => string; planning?: PlanItem[]; callHref?: string }) {
  const index = journey.steps.findIndex((s) => s.key === journey.current);
  const a = journey.action;
  const magnet = useMagnetic<HTMLAnchorElement>();
  const secured = journey.lock.locked;
  const doneCount = journey.lock.items.filter((x) => x.done).length;
  return (
    <section className="rounded-[16px] border border-border bg-panel/95 shadow-[var(--shadow-card)] backdrop-blur-sm" aria-label="Your booking" data-tour="portal-journey">
      <div className="flex flex-col gap-4 px-5 py-5 md:flex-row md:items-center md:gap-6 md:px-6" aria-live="polite">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[2.5px] text-gold">Your next step{index >= 0 && <span className="ml-2 font-normal normal-case tracking-normal text-muted">Step {index + 1} of {journey.steps.length}</span>}</p>
          <p className="mt-1 font-display text-[28px] leading-tight" data-testid="journey-title">{journey.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/90 sm:text-[15px]">{journey.now}</p>
          {journey.next && <p className="text-sm text-muted">{journey.next}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 md:items-end">
          {a && (
            <Link
              href={actionHref(a)}
              ref={magnet}
              className="magnetic portal-cta inline-flex items-center justify-center gap-2.5 rounded-[12px] px-6 py-3 text-[15px] font-semibold text-[var(--on-gold)] shadow-[0_8px_24px_-10px_var(--gold)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--panel)] sm:text-base"
              style={{ background: "linear-gradient(160deg, var(--gold-light), var(--gold) 60%)" }}
              data-tour="portal-next-action"
            >
              {a.label} <ArrowRight size={17} aria-hidden />
            </Link>
          )}
          {!secured && callHref && (
            <Link href={callHref} className="text-center text-sm font-medium text-gold underline-offset-2 hover:underline md:text-right" data-testid="journey-call">
              Questions first? Schedule a planning call
            </Link>
          )}
        </div>
      </div>
      {!secured && callHref && <p className="-mt-2 px-5 pb-4 text-xs text-muted md:px-6 md:text-right">A planning call doesn&apos;t hold your date. Your deposit does.</p>}
      <div className="mx-5 h-px bg-border md:mx-6" aria-hidden />
      <div className="grid grid-cols-1 gap-0 md:grid-cols-2">
        <div className="px-5 py-4 md:px-6" data-tour="portal-date-lock">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-display text-xl">Reserve your date</h3>
            <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", secured ? "bg-status-approved/15 text-status-approved" : "bg-gold/10 text-gold")}>{secured ? "Secured" : `${doneCount} of 3 done`}</span>
          </div>
          <ol className="flex flex-col gap-2">
            {journey.lock.items.map((it, n) => {
              const current = !secured && !it.done && journey.lock.items.findIndex((x) => !x.done) === n;
              const body = (
                <>
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold", it.done ? "border-gold bg-gold text-[var(--on-gold)]" : current ? "border-2 border-gold text-gold" : "border-[var(--taupe)] text-muted")} aria-hidden>
                    {it.done ? <Check size={13} strokeWidth={3} /> : n + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm font-semibold", !it.done && !current && "text-foreground/70")}>{it.label}</span>
                    <span className="block text-xs text-muted">{it.done ? "Done" : it.detail}</span>
                  </span>
                  {current && it.action && <ArrowRight size={15} className="shrink-0 text-gold" aria-hidden />}
                  <span className="sr-only">{it.done ? " (done)" : current ? " (next)" : " (not yet)"}</span>
                </>
              );
              const cls = cn("flex items-center gap-3 rounded-[12px] border px-3 py-2.5", current ? "border-gold bg-gold/5" : "border-transparent");
              return <li key={it.key}>{current && it.action ? <Link href={actionHref(it.action)} className={cn(cls, "hover:bg-gold/10")}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
            })}
          </ol>
          {secured && <p className="mt-2 flex items-center gap-2 text-sm font-medium text-status-approved"><CalendarCheck size={16} aria-hidden /> Your date is secured. We can&apos;t wait!</p>}
        </div>
        <div className="border-t border-border px-5 py-4 md:border-l md:border-t-0 md:px-6" data-tour="portal-planning" data-testid="journey-planning">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-display text-xl">Plan your event</h3>
            {!secured && <span className="flex items-center gap-1 rounded-full bg-black/5 px-2.5 py-0.5 text-[11px] font-semibold text-muted"><Lock size={11} aria-hidden /> Opens once your date is secured</span>}
          </div>
          {planning && planning.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {planning.map((p) => {
                const open = p.available;
                const body = (
                  <>
                    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs", p.done ? "bg-status-approved/15 text-status-approved" : open ? "bg-gold/10 text-gold" : "bg-black/5 text-muted")} aria-hidden>
                      {p.done ? <Check size={13} strokeWidth={3} /> : open ? <ArrowRight size={13} /> : <Lock size={12} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm font-medium", !open && "text-foreground/60")}>{p.label}</span>
                      <span className="block text-xs text-muted">{p.done ? "Done" : open ? p.detail : p.lockedNote}</span>
                    </span>
                  </>
                );
                const cls = "flex items-center gap-3 rounded-[10px] px-2 py-2";
                return <li key={p.key}>{open ? <Link href={p.href} className={cn(cls, "hover:bg-gold/5")}>{body}</Link> : <div className={cls} aria-disabled>{body}</div>}</li>;
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Music, timeline, venue details and your planning meeting open here once your date is secured.</p>
          )}
        </div>
      </div>
    </section>
  );
}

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
