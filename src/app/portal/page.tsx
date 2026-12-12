"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Music } from "lucide-react";
import { PortalTopHeader } from "@/components/portal/portal-top-header";
import { ClientJourneyPanel } from "@/components/portal/client-event-layout";
import { eventTypePhoto } from "@/lib/project-photos";
import { planningItems } from "@/lib/portal-planning";
import type { EventCategory } from "@/lib/event-category";
import type { Journey } from "@/lib/portal-journey";
import { PORTAL_THEMES, resolvePortalTheme } from "@/lib/portal-themes";

interface NextStep {
  title: string;
  now: string;
  label: string | null;
  href: string;
  step: number;
  locked: boolean;
  journey: Journey;
  school: boolean;
}

interface EventRow {
  id: string;
  title: string;
  starts_at: string | null;
  timezone?: string | null;
  status: string;
  event_category?: EventCategory | null;
  portal_hero_image_url?: string | null;
  portal_hero_settings?: { portalTheme?: string | null } | null;
  djs: { display_name: string; photo_url: string | null } | null;
  venues: { name: string } | null;
  next?: NextStep | null;
}

interface StaffRow {
  id: string;
  title: string | null;
  status: string;
  startsAt: string | null;
  isTest: boolean;
  client: string | null;
  venue: string | null;
  next: NextStep | null;
}

const fmtDate = (iso: string | null, tz?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: tz ?? undefined, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Date to be confirmed");
const hrefFor = (eventId: string) => (a: NonNullable<Journey["action"]>) => (a.path === "plan" ? `/portal/events/${eventId}/plan` : a.path === "package" ? `/portal/events/${eventId}/package` : a.tab && a.tab !== "overview" ? `/portal/events/${eventId}?tab=${a.tab}` : `/portal/events/${eventId}`);

/**
 * "Your events": where signing in lands when there's more than one event
 * (one event opens straight into it), and where "Your events" and the logo
 * lead. Same look as the event page; each event shows its booking progress
 * and the one next step. Staff get every client's portal to look at.
 */
export default function PortalHomePage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState<string | null>(null);
  const [hasClient, setHasClient] = useState<boolean | null>(null);
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [byCategory, setByCategory] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/portal/me");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load your portal");
        // One booking: straight into it (its page has the same progress and next step).
        if ((data.events ?? []).length === 1 && !data.staff) {
          router.replace(`/portal/events/${data.events[0].id}`);
          return;
        }
        setFirstName(data.client?.first_name ?? null);
        setHasClient(!!data.client);
        setNow(Date.now());
        setByCategory(data.portalThemeByCategory ?? {});
        setEvents(data.events ?? []);
        setStaff(data.staff ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    })();
  }, [router]);

  const upcoming = (events ?? []).filter((e) => !e.starts_at || now === null || Date.parse(e.starts_at) > now - 12 * 3600_000);
  const past = (events ?? []).filter((e) => !upcoming.includes(e));
  // The event pages' color theme, when every upcoming event shares one (otherwise the standard look).
  const themes = [...new Set(upcoming.map((e) => resolvePortalTheme(e.event_category, e.portal_hero_settings?.portalTheme, byCategory)))];
  const theme = themes.length === 1 ? themes[0] : null;
  const themeDark = !!theme && !!PORTAL_THEMES.find((t) => t.id === theme)?.dark;
  useEffect(() => {
    if (!theme) return;
    const body = document.body;
    body.dataset.portalTheme = theme;
    if (themeDark) body.dataset.portalThemeDark = "";
    else delete body.dataset.portalThemeDark;
    return () => {
      delete body.dataset.portalTheme;
      delete body.dataset.portalThemeDark;
    };
  }, [theme, themeDark]);

  return (
    <div className="relative isolate min-h-dvh bg-background" data-portal-theme={theme ?? undefined} data-portal-theme-dark={themeDark ? "" : undefined}>
      <PortalTopHeader firstName={firstName} exitHref={staff ? "/admin" : null} />
      <div className="px-[4%] pb-16 pt-6">
        <p className="text-[11px] font-semibold uppercase tracking-[3px] text-gold">{staff && !hasClient ? "Client portals" : "Your events"}</p>
        <h1 className="mt-2 font-display text-4xl leading-[1.08] sm:text-[44px]">{staff && !hasClient ? "See what your clients see" : firstName ? `Welcome back, ${firstName}` : "Welcome back"}</h1>
        {error && <p className="mt-6 rounded-[12px] border border-status-declined/40 bg-status-declined/10 p-4 text-sm" role="alert">{error}</p>}
        {events === null && !error && <p className="mt-6 text-sm text-muted">Loading…</p>}

        {hasClient === false && !staff && (
          <section className="mt-6 max-w-2xl rounded-[16px] border border-border bg-panel/95 p-6 shadow-[var(--shadow-card)]">
            <p className="font-display text-2xl">We couldn&apos;t find an event on this account yet</p>
            <p className="mt-2 text-sm text-muted">If you&apos;ve booked with us, sign in with the same email you used on your booking request. Otherwise, reply to any of our emails and we&apos;ll connect your event.</p>
          </section>
        )}

        {upcoming.length > 0 && (
          <div className="mt-6 flex flex-col gap-8">
            {upcoming.map((e) => (
              <EventCard key={e.id} e={e} />
            ))}
          </div>
        )}

        {past.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 font-display text-2xl">Past events</h2>
            <ul className="flex flex-col divide-y divide-border rounded-[16px] border border-border bg-panel/95">
              {past.map((e) => (
                <li key={e.id}>
                  <Link href={`/portal/events/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-gold/[0.04]">
                    <span className="font-medium">{e.title}</span>
                    <span className="text-sm text-muted">{fmtDate(e.starts_at, e.timezone)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {staff && <StaffPortals rows={staff} />}
      </div>
    </div>
  );
}

/** One event, laid out like the top of its event page: photo and details, then the same "Your booking" panel. */
function EventCard({ e }: { e: EventRow }) {
  const photo = e.portal_hero_image_url || eventTypePhoto(e.event_category ?? null, "banner", { school: e.next?.school });
  return (
    <article className="flex flex-col gap-4" data-testid="portal-event-card">
      <Link href={`/portal/events/${e.id}`} className="group grid overflow-hidden rounded-[16px] border border-border bg-panel/95 shadow-[var(--shadow-card)] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="relative aspect-[16/7] md:aspect-auto md:min-h-[220px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- event photos come from storage or the bundled set */}
          <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        </div>
        <div className="flex flex-col justify-center gap-3 p-6">
          <h2 className="font-display text-3xl leading-tight">{e.title}</h2>
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]">
            <span className="flex items-center gap-2"><CalendarDays size={16} className="opacity-80" aria-hidden /> {fmtDate(e.starts_at, e.timezone)}</span>
            {e.venues?.name && <span className="flex items-center gap-2"><MapPin size={16} className="opacity-80" aria-hidden /> {e.venues.name}</span>}
          </p>
          <p className="flex items-center gap-2 text-sm text-muted"><Music size={15} aria-hidden /> {e.djs?.display_name ? `Your DJ: ${e.djs.display_name}` : "Your DJ will be introduced once you're booked"}</p>
          <span className="text-sm font-semibold text-gold">Open your event →</span>
        </div>
      </Link>
      {e.next && <ClientJourneyPanel journey={e.next.journey} actionHref={hrefFor(e.id)} callHref={`/portal/events/${e.id}/plan?call=1`} planning={planningItems({ eventId: e.id, school: e.next.school, wedding: e.event_category === "wedding", secured: e.next.journey.lock.locked, startsAt: e.starts_at })} />}
    </article>
  );
}

/** Staff opening the portal: every upcoming client portal, read-only, with the client's next step. */
function StaffPortals({ rows }: { rows: StaffRow[] }) {
  return (
    <section className="mt-6 flex flex-col gap-3" data-tour="portal-staff-directory" data-testid="portal-staff-directory">
      <p className="max-w-3xl text-sm text-muted">You&apos;re signed in as staff. Open any client&apos;s portal to see exactly what they see, including Choose your package. Previews are read-only; on test projects you can act as the advisor or billing contact. <Link href="/admin" className="font-semibold text-gold underline-offset-2 hover:underline">Back to the office</Link></p>
      {!rows.length && <p className="text-sm text-muted">No upcoming projects.</p>}
      <ul className="flex flex-col divide-y divide-border rounded-[16px] border border-border bg-panel/95 shadow-[var(--shadow-card)]">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="font-display text-xl leading-tight">
                {r.title ?? "Untitled project"} {r.isTest && <span className="ml-1 align-middle rounded-full border border-dashed border-gold px-2 font-sans text-[10px] font-semibold text-gold">Test</span>}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1 text-sm text-muted">
                <CalendarDays size={13} aria-hidden /> {fmtDate(r.startsAt)}
                {r.client ? ` · ${r.client}` : ""}
                {r.venue ? ` · ${r.venue}` : ""}
              </p>
              {r.next && <p className="mt-1 text-sm">Next step: <b>{r.next.title}</b> <span className="text-muted">(step {r.next.step} of 5)</span></p>}
            </div>
            <Link href={`/portal/events/${r.id}`} className="rounded-[12px] border border-border px-4 py-2 text-sm font-semibold hover:border-gold">Client view</Link>
            <Link href={`/portal/events/${r.id}/plan`} className="rounded-[12px] px-4 py-2 text-sm font-semibold text-[var(--on-gold)]" style={{ background: "linear-gradient(160deg, var(--gold-light), var(--gold) 60%)" }}>Package &amp; quote</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
