/**
 * The app's invoice, worked out from what the project already knows. Pure:
 * no database, so the same rules run in tests, on the server and in the UI.
 *
 * Where the lines come from, first match wins:
 *  1. the client's Choose-your-package quote (package, add-ons, included items)
 *  2. the package on the project (package_snapshot, with any add-ons on it)
 *  3. nothing itemized: one "DJ services" line for the price the office set
 * The total is always the project's price when the office set one
 * (final_amount, else quoted_amount); a difference from the itemized lines
 * shows as its own "Price adjustment" line rather than being hidden.
 */

export type InvoiceLineKind = "package" | "addon" | "included" | "service" | "adjustment";
export interface InvoiceLine {
  kind: InvoiceLineKind;
  name: string;
  detail?: string;
  cents: number;
}

export type DueUnit = "days" | "weeks" | "months";
export interface BalanceRule {
  anchor: "before_event" | "after_signing";
  amount: number;
  unit: DueUnit;
}

export const DEFAULT_BALANCE_RULE: BalanceRule = { anchor: "before_event", amount: 14, unit: "days" };

/** Quick choices for the due-date control; anything else is "Custom". */
export const BALANCE_RULE_PRESETS: { label: string; rule: BalanceRule }[] = [
  { label: "1 month before the event", rule: { anchor: "before_event", amount: 1, unit: "months" } },
  { label: "2 weeks before the event", rule: { anchor: "before_event", amount: 2, unit: "weeks" } },
  { label: "1 week before the event", rule: { anchor: "before_event", amount: 1, unit: "weeks" } },
  { label: "On the event day", rule: { anchor: "before_event", amount: 0, unit: "days" } },
  { label: "1 week after signing", rule: { anchor: "after_signing", amount: 1, unit: "weeks" } },
  { label: "1 month after signing", rule: { anchor: "after_signing", amount: 1, unit: "months" } }
];

export function parseBalanceRule(v: unknown): BalanceRule | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const anchor = r.anchor === "after_signing" ? "after_signing" : r.anchor === "before_event" ? "before_event" : null;
  const unit = r.unit === "weeks" || r.unit === "months" || r.unit === "days" ? r.unit : null;
  const amount = Number(r.amount);
  if (!anchor || !unit || !Number.isInteger(amount) || amount < 0 || amount > (unit === "days" ? 365 : unit === "weeks" ? 52 : 12)) return null;
  return { anchor, amount, unit };
}

const plural = (n: number, unit: DueUnit) => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;

export function describeBalanceRule(r: BalanceRule): string {
  if (r.anchor === "before_event") return r.amount === 0 ? "on the event day" : `${plural(r.amount, r.unit)} before the event`;
  return r.amount === 0 ? "when the agreement is signed" : `${plural(r.amount, r.unit)} after the agreement is signed`;
}

/** A calendar date (YYYY-MM-DD) in the event's time zone. */
export function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function shift(date: string, amount: number, unit: DueUnit, sign: 1 | -1): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (unit === "months") {
    const target = new Date(Date.UTC(y, m - 1 + sign * amount, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d, last));
    return target.toISOString().slice(0, 10);
  }
  t.setUTCDate(t.getUTCDate() + sign * amount * (unit === "weeks" ? 7 : 1));
  return t.toISOString().slice(0, 10);
}

/**
 * When the balance is due, as YYYY-MM-DD. After-signing dates wait for the
 * signature (null until then) and never fall after the event day.
 */
export function balanceDueDate(rule: BalanceRule, input: { startsAt: string | null; signedAt: string | null; timeZone: string }): string | null {
  const eventDay = input.startsAt ? localDate(input.startsAt, input.timeZone) : null;
  if (rule.anchor === "before_event") return eventDay ? shift(eventDay, rule.amount, rule.unit, -1) : null;
  if (!input.signedAt) return null;
  const due = shift(localDate(input.signedAt, input.timeZone), rule.amount, rule.unit, 1);
  return eventDay && due > eventDay ? eventDay : due;
}

export function formatDueDate(date: string | null): string | null {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export interface PlanQuoteLike {
  packageId?: string;
  packageName?: string;
  lines?: { kind: "package" | "addon" | "included"; name: string; cents: number }[];
  totalCents?: number;
  depositCents?: number;
}

export interface InvoiceSourceEvent {
  title?: string | null;
  event_type?: string | null;
  quoted_amount: number | null;
  final_amount: number | null;
  deposit_amount: number | null;
  package_id?: string | null;
  package_snapshot?: unknown;
}

export interface InvoiceDraft {
  lines: InvoiceLine[];
  totalCents: number;
  depositCents: number;
  packageName: string | null;
  packageHours: number | null;
  includes: string[];
  source: "plan" | "package" | "price";
}

const toCents = (dollars: number | null | undefined) => (dollars == null || !Number.isFinite(Number(dollars)) ? null : Math.round(Number(dollars) * 100));
const sum = (lines: InvoiceLine[]) => lines.reduce((n, l) => n + l.cents, 0);
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : []);

export function buildInvoiceDraft(input: { event: InvoiceSourceEvent; planQuote: PlanQuoteLike | null; policy: { type: "percent" | "flat"; value: number } | null }): InvoiceDraft | null {
  const { event, planQuote, policy } = input;
  const snap = (event.package_snapshot && typeof event.package_snapshot === "object" ? event.package_snapshot : null) as {
    id?: string;
    name?: string;
    price?: number | null;
    hours?: number | null;
    features?: unknown;
    included_addons?: unknown;
    addons?: { name?: string; price?: number }[];
  } | null;

  let lines: InvoiceLine[] = [];
  let source: InvoiceDraft["source"] = "price";
  let packageName: string | null = null;
  const usePlan = !!planQuote?.lines?.length && (!event.package_id || !planQuote.packageId || planQuote.packageId === event.package_id);
  if (usePlan && planQuote?.lines) {
    source = "plan";
    packageName = planQuote.packageName ?? snap?.name ?? null;
    lines = planQuote.lines.map((l) => ({ kind: l.kind, name: l.name, cents: l.kind === "included" ? 0 : Math.max(0, Math.round(l.cents)), ...(l.kind === "included" ? { detail: "Included" } : {}) }));
  } else if (snap?.name && toCents(snap.price) != null) {
    source = "package";
    packageName = snap.name;
    lines = [{ kind: "package", name: snap.name, cents: toCents(snap.price) ?? 0 }];
    for (const a of Array.isArray(snap.addons) ? snap.addons : []) if (a?.name) lines.push({ kind: "addon", name: a.name, cents: toCents(a.price) ?? 0 });
    for (const n of strList(snap.included_addons)) lines.push({ kind: "included", name: n, detail: "Included", cents: 0 });
  }

  const officePrice = toCents(event.final_amount) ?? toCents(event.quoted_amount);
  if (!lines.length) {
    if (!officePrice) return null;
    const what = event.event_type?.trim();
    lines = [{ kind: "service", name: what ? `DJ entertainment: ${what}` : "DJ entertainment", cents: officePrice }];
  } else if (officePrice != null && officePrice !== sum(lines)) {
    lines.push({ kind: "adjustment", name: "Price adjustment", detail: "Agreed price for this event", cents: officePrice - sum(lines) });
  }
  const totalCents = Math.max(0, sum(lines));
  if (totalCents <= 0) return null;

  const set = toCents(event.deposit_amount);
  let depositCents = set ?? 0;
  if (set == null && planQuote?.depositCents && source === "plan") depositCents = planQuote.depositCents;
  else if (set == null && policy) depositCents = policy.type === "flat" ? Math.round(policy.value * 100) : Math.round((totalCents * policy.value) / 100);
  depositCents = Math.max(0, Math.min(depositCents, totalCents));

  return {
    lines,
    totalCents,
    depositCents,
    packageName,
    packageHours: snap?.hours != null && Number.isFinite(Number(snap.hours)) ? Number(snap.hours) : null,
    includes: strList(snap?.features),
    source
  };
}

/** The plain-text lines an agreement prints ("The Hits DJ Package — $1,800.00"). */
export function lineItemsText(lines: InvoiceLine[], totalCents: number): string {
  const rows = lines.map((l) => `${l.name}${l.detail && l.kind !== "included" ? ` (${l.detail})` : ""} — ${l.kind === "included" ? "Included" : dollars(l.cents)}`);
  rows.push(`Total — ${dollars(totalCents)}`);
  return rows.join("\n");
}

export const dollars = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function invoiceNumber(year: number, n: number) {
  return `DC-${year}-${String(n).padStart(4, "0")}`;
}

/** Paid status of an invoice from the money received. */
export function invoicePayStatus(totalCents: number, paidCents: number, depositCents: number): "paid" | "deposit_paid" | "partially_paid" | "unpaid" {
  if (totalCents > 0 && paidCents >= totalCents) return "paid";
  if (depositCents > 0 && paidCents >= depositCents) return "deposit_paid";
  return paidCents > 0 ? "partially_paid" : "unpaid";
}
