/**
 * One description of the package a client has chosen, shared by the client's
 * portal, the office project page and the DJ's project page, so all three
 * show the same package, lines, total and status words.
 *
 * Clients choose on Plan Your Event (saved in event_plans with its quote).
 * Older projects may instead have a selection from the package builder
 * (event_package_selections). The plan wins when both exist, because it is
 * what the client's portal books from.
 */

import type { PriceBreakdown } from "@/lib/packages/types";
import type { Quote } from "@/lib/plan/quote";

export type ClientPackageStatus = "saved" | "requested" | "agreement" | "deposit" | "booked" | "approved" | "expired" | "conflict";

export interface ClientPackageLine {
  label: string;
  cents: number;
  included?: boolean;
}

export interface ClientPackageSummary {
  source: "plan" | "builder";
  packageName: string;
  status: ClientPackageStatus;
  /** The same words everywhere, so the office, the DJ and the client can talk about it. */
  statusLabel: string;
  lines: ClientPackageLine[];
  totalCents: number;
  depositCents: number | null;
  /** Prices on request: no firm total yet. */
  priced: boolean;
  savedAt: string | null;
  expiresAt: string | null;
}

export const PACKAGE_STATUS_LABEL: Record<ClientPackageStatus, string> = {
  saved: "Saved quote",
  requested: "Sent for review",
  agreement: "Agreement next",
  deposit: "Deposit next",
  booked: "Booked",
  approved: "Approved",
  expired: "Quote expired",
  conflict: "Date needs a check"
};

type PlanStateLike = "draft" | "saved" | "awaiting_agreement" | "awaiting_deposit" | "payment_pending" | "confirmed" | "conflict" | string;

export function summaryFromPlan(p: { state: PlanStateLike; quote: (Quote & { computedAt?: string }) | null; quoteExpiresAt: string | null; savedAt?: string | null }, now = Date.now()): ClientPackageSummary | null {
  const q = p.quote;
  if (!q) return null;
  const expired = !!p.quoteExpiresAt && Date.parse(p.quoteExpiresAt) < now;
  const status: ClientPackageStatus =
    p.state === "confirmed" ? "booked"
    : p.state === "awaiting_agreement" ? "agreement"
    : p.state === "awaiting_deposit" || p.state === "payment_pending" ? "deposit"
    : p.state === "conflict" ? "conflict"
    : expired ? "expired"
    : "saved";
  return {
    source: "plan",
    packageName: q.packageName,
    status,
    statusLabel: PACKAGE_STATUS_LABEL[status],
    lines: q.lines.map((l) => ({ label: l.name, cents: l.cents, included: l.kind === "included" })),
    totalCents: q.totalCents,
    depositCents: q.depositCents || null,
    priced: q.priceable !== false,
    savedAt: p.savedAt ?? q.computedAt ?? null,
    expiresAt: p.quoteExpiresAt
  };
}

export function summaryFromBuilder(s: { status: string; price_snapshot: PriceBreakdown | null; updated_at?: string | null }, packageName: string | null): ClientPackageSummary | null {
  const b = s.price_snapshot;
  if (!b || s.status === "draft" || s.status === "superseded") return null;
  const status: ClientPackageStatus = s.status === "confirmed" ? "approved" : s.status === "requested" ? "requested" : "saved";
  const lines: ClientPackageLine[] = [{ label: "Base price", cents: b.baseCents }, ...b.lines.map((l) => ({ label: l.chargedQuantity > 1 ? `${l.label} × ${l.chargedQuantity}` : l.label, cents: l.amountCents, included: l.amountCents === 0 && !l.requiresQuote }))];
  if (b.overtimeCents) lines.push({ label: b.overtimeNote ?? "Overtime", cents: b.overtimeCents });
  for (const a of b.adjustments ?? []) lines.push({ label: a.label, cents: a.amountCents });
  if (b.travelCents) lines.push({ label: "Travel", cents: b.travelCents });
  if (b.discountCents) lines.push({ label: "Discounts", cents: -b.discountCents });
  if (b.feeCents) lines.push({ label: "Fees", cents: b.feeCents });
  if (b.taxCents) lines.push({ label: "Tax", cents: b.taxCents });
  return {
    source: "builder",
    packageName: packageName ?? "Custom package",
    status,
    statusLabel: PACKAGE_STATUS_LABEL[status],
    lines,
    totalCents: b.totalCents,
    depositCents: b.depositCents || null,
    priced: !b.requiresQuote,
    savedAt: s.updated_at ?? null,
    expiresAt: null
  };
}
