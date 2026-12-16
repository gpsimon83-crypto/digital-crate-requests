/**
 * The app's invoice (migration 0086), server side. One per project:
 *  - syncInvoice keeps a draft in step with the package, add-ons and price;
 *    an issued invoice only takes signed change orders, as their own line.
 *  - issueInvoice freezes it when the agreement is sent.
 *  - reopenInvoice returns it to draft when that unsigned agreement is voided
 *    or replaced, so the next agreement can carry a new price.
 *  - invoiceView adds what's been paid, the deposit and the balance due date.
 * Every function is a no-op (returns null) before migration 0086 is run.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { planSettings } from "@/lib/plan/server";
import {
  balanceDueDate,
  buildInvoiceDraft,
  describeBalanceRule,
  formatDueDate,
  invoiceNumber,
  invoicePayStatus,
  parseBalanceRule,
  type BalanceRule,
  type InvoiceLine,
  type PlanQuoteLike
} from "./build";

export interface InvoiceRow {
  event_id: string;
  number: string;
  revision: number;
  status: "draft" | "issued";
  lines: InvoiceLine[];
  total_cents: number;
  deposit_cents: number;
  package_name: string | null;
  package_hours: number | null;
  includes: string[];
  source: string | null;
  balance_rule: BalanceRule | null;
  balance_rule_set_by: string | null;
  contract_id: string | null;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
}

const EVENT_COLS = "id, title, event_type, starts_at, timezone, quoted_amount, final_amount, deposit_amount, package_id, package_snapshot";

type Ev = {
  id: string;
  title: string | null;
  event_type: string | null;
  starts_at: string | null;
  timezone: string | null;
  quoted_amount: number | null;
  final_amount: number | null;
  deposit_amount: number | null;
  package_id: string | null;
  package_snapshot: unknown;
};

async function readRow(db: SupabaseClient, eventId: string): Promise<{ row: InvoiceRow | null; ready: boolean }> {
  try {
    const { data, error } = await db.from("client_invoices").select("*").eq("event_id", eventId).maybeSingle();
    if (error) return { row: null, ready: false };
    return { row: (data as InvoiceRow | null) ?? null, ready: true };
  } catch {
    return { row: null, ready: false };
  }
}

async function nextNumber(db: SupabaseClient, attempt: number): Promise<string> {
  const year = new Date().getFullYear();
  const { data } = await db.from("client_invoices").select("number").like("number", `DC-${year}-%`);
  const highest = (data ?? []).reduce((n, r) => Math.max(n, Number(String((r as { number: string }).number).split("-")[2]) || 0), 0);
  return invoiceNumber(year, highest + 1 + attempt);
}

const centsOf = (d: number | null | undefined) => (d == null ? null : Math.round(Number(d) * 100));

/** Keeps the invoice in step with the project. Returns the row (null when there's no price yet, or before 0086). */
export async function syncInvoice(db: SupabaseClient, eventId: string): Promise<InvoiceRow | null> {
  const { row, ready } = await readRow(db, eventId);
  if (!ready) return null;
  const { data: ev } = await db.from("events").select(EVENT_COLS).eq("id", eventId).maybeSingle();
  if (!ev) return row;
  const event = ev as Ev;
  const now = new Date().toISOString();

  if (row?.status === "issued") {
    // Frozen with the agreement. A signed change order to the price lands as its own line.
    const target = centsOf(event.final_amount) ?? centsOf(event.quoted_amount);
    if (target == null || target === row.total_cents) return row;
    const day = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const lines = [...row.lines, { kind: "adjustment" as const, name: "Change order", detail: `Price changed ${day}`, cents: target - row.total_cents }];
    const { data } = await db.from("client_invoices").update({ lines, total_cents: Math.max(0, target), updated_at: now }).eq("event_id", eventId).eq("status", "issued").select("*").maybeSingle();
    return (data as InvoiceRow | null) ?? row;
  }

  const { data: plan } = await db.from("event_plans").select("quote").eq("event_id", eventId).maybeSingle();
  const settings = await planSettings(db);
  const draft = buildInvoiceDraft({ event, planQuote: ((plan as { quote?: PlanQuoteLike } | null)?.quote ?? null) as PlanQuoteLike | null, policy: settings.policy });
  const fields = draft
    ? { lines: draft.lines, total_cents: draft.totalCents, deposit_cents: draft.depositCents, package_name: draft.packageName, package_hours: draft.packageHours, includes: draft.includes, source: draft.source }
    : { lines: [], total_cents: 0, deposit_cents: 0, package_name: null, package_hours: null, includes: [], source: null };

  if (row) {
    const same = JSON.stringify(row.lines) === JSON.stringify(fields.lines) && row.total_cents === fields.total_cents && row.deposit_cents === fields.deposit_cents && row.package_name === fields.package_name && JSON.stringify(row.includes ?? []) === JSON.stringify(fields.includes);
    if (same) return row.total_cents > 0 ? row : null;
    const { data } = await db.from("client_invoices").update({ ...fields, updated_at: now }).eq("event_id", eventId).eq("status", "draft").select("*").maybeSingle();
    const next = (data as InvoiceRow | null) ?? row;
    return next.total_cents > 0 ? next : null;
  }
  if (!draft) return null;
  // A project whose agreement already went out (before invoices existed) starts with its invoice issued.
  const { data: out } = await db.from("contracts").select("id, status, sent_at").eq("event_id", eventId).in("status", ["sent", "signed"]).order("created_at", { ascending: false }).limit(1);
  const already = ((out ?? []) as { id: string; sent_at: string | null }[])[0];
  const issued = already ? { status: "issued", contract_id: already.id, issued_at: already.sent_at ?? now } : {};
  for (let attempt = 0; attempt < 8; attempt++) {
    const number = await nextNumber(db, attempt);
    const { data, error } = await db.from("client_invoices").insert({ event_id: eventId, number, ...fields, ...issued }).select("*").maybeSingle();
    if (!error && data) return data as InvoiceRow;
    // Another request made this project's invoice first: use it.
    const again = await readRow(db, eventId);
    if (again.row) return again.row;
  }
  return null;
}

/** Sending the agreement: freeze the invoice with it, and make the project's totals match it. */
export async function issueInvoice(db: SupabaseClient, eventId: string, contractId: string): Promise<InvoiceRow | null> {
  const row = await syncInvoice(db, eventId);
  if (!row) return null;
  const now = new Date().toISOString();
  const { data } = await db.from("client_invoices").update({ status: "issued", issued_at: now, contract_id: contractId, updated_at: now }).eq("event_id", eventId).select("*").maybeSingle();
  const { data: ev } = await db.from("events").select("quoted_amount, final_amount, deposit_amount").eq("id", eventId).maybeSingle();
  if (ev) {
    const e = ev as { quoted_amount: number | null; final_amount: number | null; deposit_amount: number | null };
    const updates: Record<string, number> = {};
    // Payments and the balance read the project's price: it is the invoice's total from here on.
    if ((centsOf(e.final_amount) ?? centsOf(e.quoted_amount)) !== row.total_cents) updates[e.final_amount != null ? "final_amount" : "quoted_amount"] = row.total_cents / 100;
    if (e.deposit_amount == null && row.deposit_cents > 0) updates.deposit_amount = row.deposit_cents / 100;
    if (Object.keys(updates).length) await db.from("events").update(updates).eq("id", eventId);
  }
  return (data as InvoiceRow | null) ?? row;
}

/** The unsigned agreement it was issued with was voided or replaced: back to a draft for the next one. */
export async function reopenInvoice(db: SupabaseClient, eventId: string): Promise<void> {
  const { row } = await readRow(db, eventId);
  if (!row || row.status !== "issued") return;
  if (row.contract_id) {
    const { data: c } = await db.from("contracts").select("status").eq("id", row.contract_id).maybeSingle();
    if ((c as { status?: string } | null)?.status === "signed") return;
  }
  await db.from("client_invoices").update({ status: "draft", revision: row.revision + 1, contract_id: null, issued_at: null, updated_at: new Date().toISOString() }).eq("event_id", eventId);
}

/** Is the price frozen by an agreement that's been sent but not signed? Then changing it needs a new agreement. */
export async function priceLockedBySentAgreement(db: SupabaseClient, eventId: string): Promise<{ number: string; totalCents: number } | null> {
  const { row } = await readRow(db, eventId);
  if (!row || row.status !== "issued" || !row.contract_id) return null;
  const { data: c } = await db.from("contracts").select("status").eq("id", row.contract_id).maybeSingle();
  return (c as { status?: string } | null)?.status === "sent" ? { number: row.number, totalCents: row.total_cents } : null;
}

export interface InvoiceView {
  ready: boolean;
  invoice: InvoiceRow | null;
  paidCents: number;
  balanceCents: number;
  depositOwedCents: number;
  payStatus: ReturnType<typeof invoicePayStatus> | null;
  rule: BalanceRule;
  ruleIsDefault: boolean;
  ruleText: string;
  balanceDueDate: string | null;
  balanceDueText: string;
  signedAt: string | null;
  agreementStatus: string | null;
}

export async function invoiceView(db: SupabaseClient, eventId: string): Promise<InvoiceView> {
  const invoice = await syncInvoice(db, eventId);
  const { ready } = invoice ? { ready: true } : await readRow(db, eventId);
  const settings = await planSettings(db);
  const own = parseBalanceRule(invoice?.balance_rule ?? null);
  const rule = own ?? settings.balanceDueRule;
  const { data: ev } = await db.from("events").select("starts_at, timezone").eq("id", eventId).maybeSingle();
  const e = (ev ?? {}) as { starts_at?: string | null; timezone?: string | null };
  const { data: contracts } = await db.from("contracts").select("status, signed_at, created_at").eq("event_id", eventId).neq("status", "void").order("created_at", { ascending: false });
  const latest = ((contracts ?? []) as { status: string; signed_at: string | null }[])[0] ?? null;
  const signedAt = ((contracts ?? []) as { status: string; signed_at: string | null }[]).find((c) => c.status === "signed")?.signed_at ?? null;

  const { data: pays } = await db.from("payments").select("amount_cents, status").eq("event_id", eventId).eq("status", "succeeded");
  let paidCents = ((pays ?? []) as { amount_cents: number }[]).reduce((n, p) => n + (p.amount_cents ?? 0), 0);
  try {
    const { listEventInvoices } = await import("@/lib/data/invoices");
    paidCents += (await listEventInvoices(db, eventId)).reduce((n, i) => n + (i.paid_cents ?? 0), 0);
  } catch {
    // QuickBooks links are optional
  }
  const total = invoice?.total_cents ?? 0;
  const due = balanceDueDate(rule, { startsAt: e.starts_at ?? null, signedAt, timeZone: e.timezone || "America/Chicago" });
  return {
    ready,
    invoice,
    paidCents,
    balanceCents: Math.max(0, total - paidCents),
    depositOwedCents: invoice ? Math.max(0, invoice.deposit_cents - paidCents) : 0,
    payStatus: invoice ? invoicePayStatus(total, paidCents, invoice.deposit_cents) : null,
    rule,
    ruleIsDefault: !own,
    ruleText: describeBalanceRule(rule),
    balanceDueDate: due,
    balanceDueText: formatDueDate(due) ?? (rule.anchor === "after_signing" ? `${describeBalanceRule(rule)}` : "Set once the event date is set"),
    signedAt,
    agreementStatus: latest?.status ?? null
  };
}

/** The agreement's {{tokens}} for the invoice. */
export async function invoiceMergeFields(db: SupabaseClient, eventId: string) {
  const v = await invoiceView(db, eventId);
  const inv = v.invoice;
  if (!inv) return {};
  const { lineItemsText, dollars } = await import("./build");
  const addons = inv.lines.filter((l) => l.kind === "addon");
  const included = inv.lines.filter((l) => l.kind === "included");
  return {
    invoiceNumber: inv.number,
    packageName: inv.package_name ?? inv.lines.find((l) => l.kind === "service")?.name ?? undefined,
    packageHours: inv.package_hours != null ? `${inv.package_hours} hours` : undefined,
    packageIncludes: [...(inv.includes ?? []), ...included.map((l) => l.name)].map((x) => `• ${x}`).join("\n") || undefined,
    addonsList: addons.length ? addons.map((l) => `• ${l.name} — ${dollars(l.cents)}`).join("\n") : "None",
    lineItems: lineItemsText(inv.lines, inv.total_cents),
    invoiceTotal: dollars(inv.total_cents),
    depositDue: inv.deposit_cents > 0 ? `${dollars(inv.deposit_cents)}, due when this agreement is signed` : "No deposit",
    balanceAmount: dollars(Math.max(0, inv.total_cents - inv.deposit_cents)),
    balanceDueDate: v.balanceDueDate ? formatDueDate(v.balanceDueDate)! : v.ruleText,
    balanceDueTerms: v.ruleText,
    snapshot: { number: inv.number, revision: inv.revision, total_cents: inv.total_cents, deposit_cents: inv.deposit_cents, lines: inv.lines }
  };
}
