/**
 * The one next step for an event, as the client portal's journey works it
 * out (lib/portal-journey), with the link that does it. Used on the portal's
 * opening page so nobody lands somewhere without knowing what to do next.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientJourney, type Journey } from "@/lib/portal-journey";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { computeBalance, type PaymentRow } from "@/lib/data/payments";
import { listEventInvoices, withQuickBooksPaid } from "@/lib/data/invoices";

export interface NextStep {
  title: string;
  now: string;
  label: string | null;
  href: string;
  /** Step n of 5 (Package, Contract, Payment, Planning, Event day). */
  step: number;
  locked: boolean;
  /** The same journey the event page shows (progress, date lock, next step). */
  journey: Journey;
  school: boolean;
}

type Ev = { id: string; status: string | null; starts_at: string | null; venue_id?: string | null; event_category?: string | null; package_id?: string | null; package_snapshot?: unknown; quoted_amount: number | null; final_amount: number | null; contract_status?: string | null };

export async function nextStepFor(db: SupabaseClient, ev: Ev, canSignPay = true): Promise<NextStep> {
  const school = await isSchoolEvent(db, ev).catch(() => false);
  const { data: pays } = await db.from("payments").select("amount_cents, status, kind").eq("event_id", ev.id).eq("status", "succeeded");
  const { data: k } = await db.from("contracts").select("status").eq("event_id", ev.id).neq("status", "void").order("created_at", { ascending: false }).limit(1);
  const balance = withQuickBooksPaid(computeBalance(ev, (pays ?? []) as PaymentRow[]), await listEventInvoices(db, ev.id));
  const j = clientJourney({
    status: ev.status,
    school,
    packageChosen: !!ev.package_id || !!ev.package_snapshot,
    quoted: ev.quoted_amount != null || ev.final_amount != null,
    contractStatus: ((k ?? []) as { status: string }[])[0]?.status ?? ev.contract_status ?? null,
    totalDueCents: balance.totalDueCents,
    paidCents: balance.paidCents,
    balanceCents: balance.balanceCents,
    cannotSignPay: !canSignPay,
    startsAt: ev.starts_at
  });
  const base = `/portal/events/${ev.id}`;
  const a = j.action;
  const href = !a ? base : a.path === "plan" ? `${base}/plan` : a.path === "package" ? `${base}/package` : a.tab && a.tab !== "overview" ? `${base}?tab=${a.tab}` : base;
  return { title: j.title, now: j.now, label: a?.label ?? null, href, step: ["package", "contract", "payment", "planning", "event"].indexOf(j.current) + 1, locked: j.lock.locked, journey: j, school };
}
