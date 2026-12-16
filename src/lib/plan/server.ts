/**
 * Plan Your Event, server side: the catalog for the event's type, the saved
 * plan, online booking settings, date availability and where the booking
 * stands. Booking is only treated as confirmed once the agreement is signed
 * and the deposit is verified on the server.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_BALANCE_RULE, parseBalanceRule, type BalanceRule } from "@/lib/invoices/build";
import { loadAdminCatalog } from "@/lib/data/catalog";
import { categorySlugFor } from "@/lib/catalog-recommend";
import { listEventInvoices, quickBooksRetainerPaidCents } from "@/lib/data/invoices";
import { confirmBooking, supabaseConfirmDeps } from "@/lib/security/booking-confirmation";
import { byPrice, type Answers, type Capability, type DepositPolicy, type PlanAddon, type PlanPackage, type Quote } from "./quote";

export interface PlanSettings {
  enabled: boolean;
  policy: DepositPolicy | null;
  quoteValidDays: number;
  agreementTemplateId: string | null;
  /** When the remaining balance is due unless a project sets its own (invoice). */
  balanceDueRule: BalanceRule;
}

export type PlanState = "draft" | "saved" | "awaiting_agreement" | "awaiting_deposit" | "payment_pending" | "confirmed" | "conflict";

export interface PlanRow {
  event_id: string;
  answers: Answers;
  package_id: string | null;
  addon_ids: string[];
  quote: (Quote & { computedAt: string }) | null;
  quote_expires_at: string | null;
  state: PlanState;
  reserve_key: string | null;
  reserved_at: string | null;
  deposit_requested_at: string | null;
  pay_link_opened_at: string | null;
  call_meeting_id: string | null;
  updated_at?: string;
}

export const DEFAULT_QUOTE_DAYS = 14;

export async function planSettings(db: SupabaseClient): Promise<PlanSettings & { ready: boolean }> {
  const { data, error } = await db.from("platform_settings").select("plan_settings").eq("id", true).maybeSingle();
  const raw = ((data as { plan_settings?: Record<string, unknown> } | null)?.plan_settings ?? {}) as Record<string, unknown>;
  const type = raw.depositType === "flat" ? "flat" : raw.depositType === "percent" ? "percent" : null;
  const value = Number(raw.depositValue);
  return {
    ready: !error,
    enabled: raw.enabled !== false,
    policy: type && value > 0 ? { type, value } : null,
    quoteValidDays: Number(raw.quoteValidDays) > 0 ? Math.min(90, Number(raw.quoteValidDays)) : DEFAULT_QUOTE_DAYS,
    agreementTemplateId: typeof raw.agreementTemplateId === "string" && raw.agreementTemplateId ? raw.agreementTemplateId : null,
    balanceDueRule: parseBalanceRule(raw.balanceDueRule) ?? DEFAULT_BALANCE_RULE
  };
}

const capabilities = (v: unknown): Partial<Record<Capability, boolean>> => {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { live_requests: r.live_requests === true, lighting: r.lighting === true, separate_sound: r.separate_sound === true, dj_towers: r.dj_towers === true };
};

/** The client-safe catalog for this event's type: active packages in order, the add-ons offered there, what each package includes. */
export async function planCatalog(db: SupabaseClient, event: { event_category?: string | null; event_type?: string | null }, school: boolean): Promise<{ slug: string; name: string; packages: PlanPackage[]; addons: PlanAddon[] }> {
  const slug = school ? "school-events" : categorySlugFor(event.event_category, event.event_type);
  const cat = await loadAdminCatalog(db as never, { withPayout: false });
  const category = cat.categories.find((c) => c.slug === slug && c.is_active);
  if (!category) return { slug, name: "", packages: [], addons: [] };
  const pkgs = cat.packages
    .filter((p) => p.is_active)
    .map((p) => ({ p, link: p.categories.find((l) => l.category_id === category.id) }))
    .filter((x) => !!x.link)
    .sort((a, b) => a.link!.position - b.link!.position);
  const { data: ent } = await db.from("packages").select("id, entitlements").in("id", pkgs.map((x) => x.p.id));
  const entById = new Map(((ent ?? []) as { id: string; entitlements: unknown }[]).map((r) => [r.id, capabilities(r.entitlements)]));
  const addons = cat.addons
    .filter((a) => a.is_active && (a.category_ids.length === 0 || a.category_ids.includes(category.id)))
    .map((a) => ({ id: a.id, name: a.name, description: a.description, price: a.price }));
  const addonIds = new Set(addons.map((a) => a.id));
  return {
    slug,
    name: category.name,
    addons,
    packages: pkgs.map(({ p }) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      pricing_type: p.pricing_type,
      price: p.pricing_type === "quote" ? null : p.price,
      hours: p.hours,
      features: p.features,
      entitlements: entById.get(p.id) ?? {},
      included_addon_ids: p.included_addon_ids.filter((id) => addonIds.has(id)),
      addon_prices: Object.fromEntries(Object.entries(p.addon_prices ?? {}).filter(([id]) => addonIds.has(id)))
    })).sort(byPrice)
  };
}

export async function loadPlan(db: SupabaseClient, eventId: string): Promise<{ plan: PlanRow | null; ready: boolean }> {
  const { data, error } = await db.from("event_plans").select("*").eq("event_id", eventId).maybeSingle();
  if (error) return { plan: null, ready: false };
  const r = data as (PlanRow & { addon_ids: unknown }) | null;
  return { ready: true, plan: r ? { ...r, answers: (r.answers ?? {}) as Answers, addon_ids: Array.isArray(r.addon_ids) ? (r.addon_ids as string[]) : [] } : null };
}

export async function savePlan(db: SupabaseClient, eventId: string, patch: Partial<PlanRow>, userId: string | null): Promise<PlanRow> {
  const now = new Date().toISOString();
  const { plan } = await loadPlan(db, eventId);
  if (plan) {
    const { data, error } = await db.from("event_plans").update({ ...patch, updated_by: userId, updated_at: now }).eq("event_id", eventId).select("*").single();
    if (error) throw error;
    return data as PlanRow;
  }
  const { data, error } = await db.from("event_plans").insert({ event_id: eventId, state: "draft", ...patch, updated_by: userId, updated_at: now }).select("*").single();
  if (error) throw error;
  return data as PlanRow;
}

/**
 * Is the event's date and time open? With a DJ assigned: that DJ has no
 * other confirmed booking then. Otherwise: at least one DJ is free then.
 * Real bookings block everyone; test bookings only block test bookings.
 */
export async function dateAvailability(db: SupabaseClient, event: { id: string; starts_at: string | null; ends_at: string | null; dj_id?: string | null; is_test?: boolean | null }, now = new Date()): Promise<{ available: boolean; reason: string }> {
  if (!event.starts_at) return { available: false, reason: "Your event needs a date and start time first. Message DCDJs to add it." };
  const start = Date.parse(event.starts_at);
  if (start < now.getTime()) return { available: false, reason: "That date has passed." };
  const end = event.ends_at ? Date.parse(event.ends_at) : start + 5 * 3600_000;
  const from = new Date(start - 24 * 3600_000).toISOString();
  const to = new Date(end + 24 * 3600_000).toISOString();
  const { data, error } = await db.from("events").select("id, dj_id, starts_at, ends_at, status, is_test").in("status", ["confirmed", "live"]).gte("starts_at", from).lte("starts_at", to);
  if (error) throw error;
  const busy = ((data ?? []) as { id: string; dj_id: string | null; starts_at: string; ends_at: string | null; is_test: boolean | null }[])
    .filter((o) => o.id !== event.id && (!o.is_test || event.is_test))
    .filter((o) => Date.parse(o.starts_at) < end && (o.ends_at ? Date.parse(o.ends_at) : Date.parse(o.starts_at) + 5 * 3600_000) > start);
  if (event.dj_id) {
    return busy.some((o) => o.dj_id === event.dj_id) ? { available: false, reason: "Your DJ is already booked at that time. Schedule a planning call and we'll find another way to make it work." } : { available: true, reason: "Your date is open." };
  }
  const { data: djs } = await db.from("djs").select("id, is_test");
  const roster = ((djs ?? []) as { id: string; is_test: boolean | null }[]).filter((d) => !d.is_test || event.is_test).length;
  const taken = new Set(busy.map((o) => o.dj_id ?? `unassigned:${o.id}`)).size;
  if (roster > 0 && taken >= roster) return { available: false, reason: "Every DJ is booked at that time. Schedule a planning call to talk through other options." };
  return { available: true, reason: "Your date is open." };
}

/** Deposit received and verified on the server: signature-verified Stripe deposits plus QuickBooks retainer invoices recorded paid. */
export async function depositPaidCents(db: SupabaseClient, eventId: string): Promise<number> {
  const { data } = await db.from("payments").select("amount_cents, kind, status").eq("event_id", eventId).eq("status", "succeeded");
  const stripe = ((data ?? []) as { amount_cents: number; kind: string }[]).filter((p) => p.kind === "deposit" || p.kind === "retainer").reduce((n, p) => n + p.amount_cents, 0);
  return stripe + quickBooksRetainerPaidCents(await listEventInvoices(db, eventId));
}

export async function latestContract(db: SupabaseClient, eventId: string) {
  const { data } = await db.from("contracts").select("id, status, title, body, template_id, esign_document_id, sent_at, signed_at").eq("event_id", eventId).neq("status", "void").order("created_at", { ascending: false }).limit(1);
  return ((data ?? []) as { id: string; status: string; title: string | null; body: string | null; template_id: string | null; esign_document_id: string | null; sent_at: string | null; signed_at: string | null }[])[0] ?? null;
}

/** Where an online booking stands, from the records (never from the event status alone). */
export function derivePlanState(i: { plan: PlanRow | null; contractStatus: string | null; paidCents: number; depositCents: number; eventStatus: string | null }): PlanState {
  const p = i.plan;
  if (!p) return "draft";
  if (p.state === "conflict") return "conflict";
  const signed = i.contractStatus === "signed";
  const depositIn = i.depositCents > 0 ? i.paidCents >= i.depositCents : i.paidCents > 0;
  if (signed && depositIn && ["confirmed", "live", "ended"].includes(i.eventStatus ?? "")) return "confirmed";
  if (!p.reserved_at) return p.state === "saved" ? "saved" : "draft";
  if (!signed) return "awaiting_agreement";
  if (!depositIn) return p.pay_link_opened_at ? "payment_pending" : "awaiting_deposit";
  return "payment_pending"; // verified, confirmation runs next
}

/**
 * Confirms an online booking once — and only once — the agreement is signed
 * and the deposit is verified on the server. Runs the same guarded
 * confirmation the office uses (no double-booking the DJ). Safe to call
 * any number of times.
 */
export async function finalizeReservation(db: SupabaseClient, eventId: string): Promise<PlanState | null> {
  const { plan } = await loadPlan(db, eventId);
  if (!plan?.reserved_at || plan.state === "confirmed" || plan.state === "conflict") return plan?.state ?? null;
  const { data: ev } = await db.from("events").select("id, status, deposit_amount").eq("id", eventId).maybeSingle();
  if (!ev) return null;
  const contract = await latestContract(db, eventId);
  const due = plan.quote?.depositCents ?? Math.round(Number((ev as { deposit_amount: number | null }).deposit_amount ?? 0) * 100);
  const paid = await depositPaidCents(db, eventId);
  if (contract?.status !== "signed" || (due > 0 ? paid < due : paid <= 0)) return derivePlanState({ plan, contractStatus: contract?.status ?? null, paidCents: paid, depositCents: due, eventStatus: (ev as { status: string }).status });
  const r = await confirmBooking({ eventId, isStaff: true }, supabaseConfirmDeps());
  if (r.status === 200) {
    await db.from("event_plans").update({ state: "confirmed", updated_at: new Date().toISOString() }).eq("event_id", eventId);
    return "confirmed";
  }
  if (r.status === 409 && "conflictEventId" in (r.body as object)) {
    await db.from("event_plans").update({ state: "conflict", updated_at: new Date().toISOString() }).eq("event_id", eventId);
    return "conflict";
  }
  return "payment_pending";
}
