"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GlassCard } from "@/components/ui/glass-card";
import { HeroBanner } from "@/components/ui/hero-banner";
import { DjAvatar } from "@/components/dashboard/dj-avatar";
import { createClient } from "@/lib/supabase/client";
import { pickPrimaryEvent } from "@/lib/portal-primary-event";
import { CalendarDays, User, LogOut } from "lucide-react";

interface EventRow {
  id: string;
  title: string;
  starts_at: string | null;
  status: string;
  quoted_amount: number | null;
  final_amount: number | null;
  must_play: string[] | null;
  do_not_play: string[] | null;
  contract_status: "none" | "draft" | "sent" | "signed" | "void";
  djs: { display_name: string; photo_url: string | null } | null;
  venues: { name: string } | null;
  next?: NextStep | null;
}

interface NextStep {
  title: string;
  now: string;
  label: string | null;
  href: string;
  step: number;
  locked: boolean;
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

interface Balance {
  totalDueCents: number;
  paidCents: number;
  balanceCents: number;
}

function contractLabel(e: EventRow) {
  if (e.contract_status === "signed") return { text: "Signed", tone: "text-status-approved" };
  if (e.contract_status === "sent") return { text: "Awaiting signature", tone: "text-status-pending" };
  return { text: "Not sent yet", tone: "text-muted" };
}

function timeOfDayGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function PortalHomePage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState<string | null>(null);
  const [hasClient, setHasClient] = useState<boolean | null>(null);
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [hero, setHero] = useState<{ imageUrl: string | null; heading: string | null; subheading: string | null } | null>(null);

  useEffect(() => {
    fetch("/api/branding")
      .then((r) => r.json())
      .then((data) => setHero(data.portalHero ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/portal/me");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load your portal");
        setFirstName(data.client?.first_name ?? null);
        setHasClient(!!data.client);
        setEvents(data.events ?? []);
        setStaff(data.staff ?? null);

        // A client with exactly one booking goes straight into that
        // event's full experience (hero, tabs, everything) instead of
        // this summary list — multi-event clients keep the list so they
        // can pick which one, since there's no single "primary" that's
        // obviously right to jump into.
        if ((data.events ?? []).length === 1 && !data.staff) {
          router.replace(`/portal/events/${data.events[0].id}`);
          return;
        }

        const primary = pickPrimaryEvent(data.events ?? []);
        if (primary) {
          const detailRes = await fetch(`/api/portal/events/${primary.id}`);
          const detail = await detailRes.json();
          if (detailRes.ok) setBalance(detail.balance);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primaryEvent = events ? pickPrimaryEvent(events) : null;
  const nightPlanCount = (primaryEvent?.must_play?.length ?? 0) + (primaryEvent?.do_not_play?.length ?? 0);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/portal/login");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 md:py-12">
      <div className="mb-4 flex justify-end">
        <button onClick={handleSignOut} className="flex items-center gap-1.5 text-xs text-muted hover:text-foreground">
          <LogOut size={12} /> Sign out
        </button>
      </div>

      {hero && <div className="mb-6"><HeroBanner imageUrl={hero.imageUrl} heading={hero.heading} subheading={hero.subheading} /></div>}

      {error && <p className="mb-6 text-sm text-status-declined">{error}</p>}

      {staff && <StaffPortals rows={staff} />}

      {hasClient === false && !staff && (
        <GlassCard>
          <p className="font-semibold">No event found on this account yet.</p>
          <p className="mt-2 text-sm text-muted">
            If you&rsquo;ve already booked with us, make sure you signed up with the same email you used on your booking
            request. Otherwise, reach out and we&rsquo;ll get your event connected.
          </p>
        </GlassCard>
      )}

      {primaryEvent && (
        <GlassCard neon className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {primaryEvent.djs ? (
              <DjAvatar name={primaryEvent.djs.display_name} photoUrl={primaryEvent.djs.photo_url} size={60} />
            ) : (
              <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--gold-light)] to-[var(--gold-dim)] text-black">
                <User size={28} />
              </span>
            )}
            <div>
              <p className="font-display text-2xl font-light">
                {timeOfDayGreeting()}
                {firstName ? `, ${firstName}` : ""}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
                <CalendarDays size={13} />
                {primaryEvent.starts_at ? new Date(primaryEvent.starts_at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "Date TBD"}
                {" · "}
                {primaryEvent.djs?.display_name ?? "DJ not yet assigned"}
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {primaryEvent?.next && <NextStepCard title={primaryEvent.title} next={primaryEvent.next} />}

      {primaryEvent && (
        <div className="mb-8 grid grid-cols-3 divide-x divide-border border-y border-border">
          <div className="px-4 py-4 text-center sm:text-left">
            <p className="text-[10px] uppercase tracking-[1.5px] text-muted">Contract</p>
            <p className={`mt-1 text-sm font-semibold ${contractLabel(primaryEvent).tone}`}>
              {contractLabel(primaryEvent).text}
            </p>
          </div>
          <div className="px-4 py-4 text-center sm:text-left">
            <p className="text-[10px] uppercase tracking-[1.5px] text-muted">Balance due</p>
            <p className="mt-1 text-sm font-semibold">
              {balance ? `$${(balance.balanceCents / 100).toFixed(2)}` : "—"}
            </p>
          </div>
          <div className="px-4 py-4 text-center sm:text-left">
            <p className="text-[10px] uppercase tracking-[1.5px] text-muted">Night plan</p>
            <p className="mt-1 text-sm font-semibold">{nightPlanCount > 0 ? `${nightPlanCount} songs added` : "Not started"}</p>
          </div>
        </div>
      )}

      {events && events.length === 0 && hasClient && !staff && (
        <GlassCard>
          <p className="text-sm text-muted">No events on file yet.</p>
        </GlassCard>
      )}

      {events && events.length > 0 && (
        <>
          <p className="mb-2 text-xs uppercase tracking-[1.5px] text-muted">All events</p>
          <div className="flex flex-col divide-y divide-border border-y border-border">
            {events.map((e) => (
              <Link
                key={e.id}
                href={`/portal/events/${e.id}`}
                className="flex items-center justify-between px-1 py-4 transition-colors hover:bg-gold/[0.04]"
              >
                <div>
                  <p className="font-semibold">{e.title}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                    <CalendarDays size={12} />
                    {e.starts_at ? new Date(e.starts_at).toLocaleDateString() : "Date TBD"}
                    {e.venues?.name ? ` · ${e.venues.name}` : ""}
                    {e.djs?.display_name ? ` · ${e.djs.display_name}` : ""}
                  </p>
                </div>
                <span className="max-w-[45%] text-right text-xs font-semibold text-gold">{e.next ? (e.next.locked && e.next.step >= 4 ? `Booked · ${e.next.title}` : `Next: ${e.next.title}`) : e.status.replace(/_/g, " ")}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** The one thing to do next on this event, with the button that does it. */
function NextStepCard({ title, next }: { title: string; next: NextStep }) {
  return (
    <section className="mb-8 flex flex-col gap-3 rounded-[16px] border border-gold/40 bg-gold/5 p-5 sm:flex-row sm:items-center" data-tour="portal-home-next" data-testid="portal-home-next">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[2.5px] text-gold">Next step · {title} · Step {next.step} of 5</p>
        <p className="mt-1 font-display text-2xl leading-tight">{next.title}</p>
        <p className="mt-1 text-sm text-muted">{next.now}</p>
      </div>
      <Link href={next.href} className="inline-flex shrink-0 items-center justify-center rounded-[12px] px-5 py-3 text-sm font-semibold text-[var(--on-gold)]" style={{ background: "linear-gradient(160deg, var(--gold-light), var(--gold) 60%)" }}>
        {next.label ?? "Open"}
      </Link>
    </section>
  );
}

/** Staff opening the portal: every upcoming client portal, read-only, with the client's next step. */
function StaffPortals({ rows }: { rows: StaffRow[] }) {
  return (
    <section className="flex flex-col gap-4" data-tour="portal-staff-directory" data-testid="portal-staff-directory">
      <GlassCard className="flex flex-col gap-2">
        <p className="font-display text-2xl">Client portals</p>
        <p className="text-sm text-muted">You&apos;re signed in as staff. Open any client&apos;s portal to see exactly what they see, including Plan Your Event. Previews are read-only; on test projects you can act as the advisor or billing contact from the project page.</p>
        <Link href="/admin" className="w-fit text-sm font-semibold text-gold underline-offset-2 hover:underline">Back to the office</Link>
      </GlassCard>
      {!rows.length && <p className="text-sm text-muted">No upcoming projects.</p>}
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-1 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {r.title ?? "Untitled project"} {r.isTest && <span className="ml-1 rounded-full border border-dashed border-gold px-2 text-[10px] font-semibold text-gold">Test</span>}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                <CalendarDays size={12} />
                {r.startsAt ? new Date(r.startsAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Date TBD"}
                {r.client ? ` · ${r.client}` : ""}
                {r.venue ? ` · ${r.venue}` : ""}
              </p>
              {r.next && <p className="mt-0.5 text-xs">Client&apos;s next step: <b>{r.next.title}</b></p>}
            </div>
            <Link href={`/portal/events/${r.id}`} className="rounded-[10px] border border-border px-3 py-1.5 text-xs font-semibold hover:border-gold">Client view</Link>
            <Link href={`/portal/events/${r.id}/plan`} className="rounded-[10px] border border-gold/50 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/10">Plan Your Event</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
