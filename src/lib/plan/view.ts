/**
 * Everything the Plan Your Event page needs, assembled on the server from
 * the event's own records. Shared by the GET route and the action routes
 * (which return the fresh view after each step).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { listEventInvoices, invoiceStatus } from "@/lib/data/invoices";
import { listEventPayments, computeBalance } from "@/lib/data/payments";
import { withQuickBooksPaid } from "@/lib/data/invoices";
import { buildQuote, bookedHours, type PlanAddon, type PlanPackage, type Quote } from "./quote";
import { depositPaidCents, derivePlanState, finalizeReservation, latestContract, loadPlan, planCatalog, planSettings, type PlanRow, type PlanState } from "./server";

export type PlanEvent = Record<string, unknown> & {
  id: string;
  title: string | null;
  status: string | null;
  starts_at: string | null;
  ends_at: string | null;
  timezone?: string | null;
  expected_guests?: number | null;
  venue_id?: string | null;
  event_category?: string | null;
  event_type?: string | null;
  deposit_amount?: number | null;
  dj_id?: string | null;
  is_test?: boolean | null;
  event_code?: string | null;
  venues?: { name?: string | null } | null;
  djs?: { display_name?: string | null } | null;
};

export interface PlanTask {
  key: "music" | "student_requests" | "timeline" | "venue" | "final_review";
  label: string;
  detail: string;
  done: boolean;
  href: string;
  available: boolean;
}

export interface PlanView {
  event: { id: string; title: string; startsAt: string | null; endsAt: string | null; timezone: string; venue: string | null; guests: number | null; hours: number | null; school: boolean; dj: string | null; isTest: boolean };
  catalog: { name: string; packages: PlanPackage[]; addons: PlanAddon[] };
  plan: { answers: PlanRow["answers"]; packageId: string | null; addonIds: string[]; savedAt: string | null; reservedAt: string | null; quoteExpiresAt: string | null; payLinkOpenedAt: string | null; depositRequestedAt: string | null };
  /** The saved quote, honored until it expires. */
  savedQuote: (Quote & { computedAt: string }) | null;
  quoteExpired: boolean;
  /** Today's prices for the saved selection (differs from savedQuote only after expiry or catalog changes). */
  currentQuote: Quote | null;
  state: PlanState;
  settings: { depositLabel: string; quoteValidDays: number; agreementReady: boolean; onlineBooking: boolean; eventDepositSet: boolean; policy: { type: "percent" | "flat"; value: number } | null; eventDepositDollars: number | null };
  booking: {
    contract: { id: string; status: string; title: string | null; body: string | null; esign: boolean; signedAt: string | null } | null;
    retainerInvoice: { number: string; totalCents: number; paidCents: number; payUrl: string | null; status: string } | null;
    depositPaidCents: number;
    depositDueCents: number;
    totalCents: number;
    paidCents: number;
    balanceCents: number;
  };
  call: { id: string; startsAt: string; endsAt: string; notes: string | null } | null;
  tasks: PlanTask[];
  liveRequests: { included: boolean; link: string | null };
}

const portal = (id: string, tab: string, hash = "") => `/portal/events/${id}?tab=${tab}${hash}`;

function planningTasks(ev: PlanEvent, school: boolean, confirmed: boolean, qr: boolean): PlanTask[] {
  const music = school ? (ev.school_music as { cues?: unknown[] } | null)?.cues?.length || (ev.must_play as unknown[] | null)?.length : (ev.must_play as unknown[] | null)?.length;
  const timeline = ((ev.day_timeline as { label?: string }[] | null) ?? []).filter((r) => r?.label).length;
  const venue = !!(ev.venue_load_in_notes || ev.room);
  const daysOut = ev.starts_at ? (Date.parse(ev.starts_at) - Date.now()) / 86400_000 : Infinity;
  const tasks: PlanTask[] = [
    { key: "music", label: "Music preferences", detail: school ? "Clean-edit rules, must-play and do-not-play songs" : "Must-play and do-not-play songs", done: !!music, href: portal(ev.id, "music"), available: confirmed },
    ...(qr ? [{ key: "student_requests" as const, label: "Student song requests", detail: "Share the QR code so students can request songs before the dance", done: false, href: portal(ev.id, "music", "#live-requests"), available: confirmed }] : []),
    { key: "timeline", label: "Timeline", detail: school ? "Doors, crowning, last song and lights up" : "The order of the day, with times", done: timeline > 1, href: portal(ev.id, school ? "planner" : "music"), available: confirmed },
    { key: "venue", label: "Venue details", detail: "Load-in, room and day-of contacts", done: venue, href: portal(ev.id, school ? "planner" : "music", school ? "" : "#music-logistics"), available: confirmed },
    { key: "final_review", label: "Final review", detail: "Your DJ reviews everything with you two weeks before", done: false, href: portal(ev.id, "files"), available: confirmed && daysOut <= 21 }
  ];
  return tasks;
}

export async function buildPlanView(db: SupabaseClient, ev: PlanEvent, opts: { finalize?: boolean } = {}): Promise<PlanView> {
  const school = await isSchoolEvent(db, ev);
  const [catalog, settings, loaded] = await Promise.all([planCatalog(db, ev, school), planSettings(db), loadPlan(db, ev.id)]);
  if (opts.finalize && loaded.plan?.reserved_at) await finalizeReservation(db, ev.id);
  const { plan } = opts.finalize ? await loadPlan(db, ev.id) : loaded;
  const { data: fresh } = await db.from("events").select("status, deposit_amount, quoted_amount, final_amount, entitlements").eq("id", ev.id).maybeSingle();
  const evNow = { ...ev, ...((fresh ?? {}) as object) } as PlanEvent & { quoted_amount: number | null; final_amount: number | null; entitlements?: Record<string, unknown> | null };

  const pkg = plan?.package_id ? catalog.packages.find((p) => p.id === plan.package_id) ?? null : null;
  const currentQuote = pkg ? buildQuote({ pkg, addons: catalog.addons, addonIds: plan?.addon_ids ?? [], policy: settings.policy, eventDepositDollars: evNow.deposit_amount ?? null }) : null;
  const quoteExpired = !!plan?.quote_expires_at && Date.parse(plan.quote_expires_at) < Date.now();

  const [contract, invoices, paidDeposit, payments] = await Promise.all([latestContract(db, ev.id), listEventInvoices(db, ev.id), depositPaidCents(db, ev.id), listEventPayments(ev.id).catch(() => [])]);
  const balance = withQuickBooksPaid(computeBalance(evNow, payments.filter((p) => p.status === "succeeded")), invoices);
  const retainer = invoices.filter((i) => i.purpose === "retainer").sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const depositDue = plan?.quote?.depositCents ?? Math.round(Number(evNow.deposit_amount ?? 0) * 100);
  const state = derivePlanState({ plan, contractStatus: contract?.status ?? null, paidCents: paidDeposit, depositCents: depositDue, eventStatus: evNow.status });

  const { data: meetings } = await db.from("event_meetings").select("id, starts_at, ends_at, notes, status").eq("event_id", ev.id).eq("status", "scheduled").gte("ends_at", new Date().toISOString()).order("starts_at");
  const call = ((meetings ?? []) as { id: string; starts_at: string; ends_at: string; notes: string | null }[]).find((m) => m.id === plan?.call_meeting_id) ?? null;

  const qr = (evNow.entitlements as { live_requests?: boolean } | null)?.live_requests === true || !!pkg?.entitlements.live_requests;
  const policy = settings.policy;
  return {
    event: {
      id: ev.id,
      title: ev.title ?? "Your event",
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      timezone: ev.timezone ?? "America/Chicago",
      venue: ev.venues?.name ?? null,
      guests: ev.expected_guests ?? null,
      hours: bookedHours(ev.starts_at, ev.ends_at),
      school,
      dj: ev.djs?.display_name ?? null,
      isTest: !!ev.is_test
    },
    catalog: { name: catalog.name, packages: catalog.packages, addons: catalog.addons },
    plan: {
      answers: plan?.answers ?? {},
      packageId: plan?.package_id ?? null,
      addonIds: plan?.addon_ids ?? [],
      savedAt: plan?.updated_at ?? null,
      reservedAt: plan?.reserved_at ?? null,
      quoteExpiresAt: plan?.quote_expires_at ?? null,
      payLinkOpenedAt: plan?.pay_link_opened_at ?? null,
      depositRequestedAt: plan?.deposit_requested_at ?? null
    },
    savedQuote: plan?.quote ?? null,
    quoteExpired,
    currentQuote,
    state,
    settings: {
      depositLabel: evNow.deposit_amount && !plan?.reserved_at ? "set by DCDJs for your event" : plan?.reserved_at && plan.quote ? "as quoted when you reserved" : policy ? (policy.type === "percent" ? `${policy.value}% of the total` : `$${policy.value} flat`) : "confirmed by DCDJs with your agreement",
      quoteValidDays: settings.quoteValidDays,
      agreementReady: !!settings.agreementTemplateId || !!contract,
      onlineBooking: settings.enabled,
      eventDepositSet: !!evNow.deposit_amount,
      policy,
      eventDepositDollars: evNow.deposit_amount ?? null
    },
    booking: {
      contract: contract ? { id: contract.id, status: contract.status, title: contract.title, body: contract.status === "sent" && !contract.esign_document_id ? contract.body : null, esign: !!contract.esign_document_id, signedAt: contract.signed_at } : null,
      retainerInvoice: retainer ? { number: retainer.invoice_number, totalCents: retainer.total_cents, paidCents: retainer.paid_cents, payUrl: retainer.pay_url, status: invoiceStatus(retainer) } : null,
      depositPaidCents: paidDeposit,
      depositDueCents: depositDue,
      totalCents: balance.totalDueCents,
      paidCents: balance.paidCents,
      balanceCents: balance.balanceCents
    },
    call: call ? { id: call.id, startsAt: call.starts_at, endsAt: call.ends_at, notes: call.notes } : null,
    tasks: planningTasks(evNow, school, state === "confirmed", qr),
    liveRequests: { included: qr, link: qr && ev.event_code ? `/dance?code=${encodeURIComponent(ev.event_code)}` : null }
  };
}
