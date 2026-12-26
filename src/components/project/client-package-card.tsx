"use client";

import Link from "next/link";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusChip } from "@/components/ui/status-chip";
import type { ClientPackageSummary } from "@/lib/client-package";

function money(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

const TONE: Record<ClientPackageSummary["status"], "approved" | "pending" | "muted" | "declined"> = {
  saved: "muted",
  requested: "pending",
  agreement: "pending",
  deposit: "pending",
  booked: "approved",
  approved: "approved",
  expired: "declined",
  conflict: "declined"
};

/**
 * The client's chosen package and price. The same card, numbers and status
 * words on the client's event page, the office project page and the DJ's
 * project page, so everyone is looking at the same thing.
 */
export function ClientPackageCard({
  summary,
  audience,
  eventId,
  className,
  portalLink = true
}: {
  summary: ClientPackageSummary;
  audience: "client" | "staff";
  eventId: string;
  className?: string;
  /** Staff only: link to the client's view. DJs can't open the portal, so they get the tab name instead. */
  portalLink?: boolean;
}) {
  const expires = summary.expiresAt ? new Date(summary.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null;
  const canChange = summary.source === "plan" && !["agreement", "deposit", "booked"].includes(summary.status);
  return (
    <GlassCard className={className ? `flex flex-col gap-3 ${className}` : "flex flex-col gap-3"} data-tour="client-package-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[1.5px] text-muted">{audience === "client" ? "Your package" : "Client's package"}</p>
          <p className="mt-0.5 font-display text-xl leading-tight">{summary.packageName}</p>
        </div>
        <StatusChip tone={TONE[summary.status]} variant="dot">
          {summary.statusLabel}
        </StatusChip>
      </div>

      <div className="flex flex-col gap-1.5 text-sm">
        {summary.lines.map((l, i) => (
          <div key={`${l.label}-${i}`} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-muted">{l.label}</span>
            <span className="shrink-0 tabular-nums">{l.included ? "Included" : money(l.cents)}</span>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-2 font-semibold">
          <span>Total</span>
          <span className="tabular-nums" data-testid="client-package-total">{summary.priced ? money(summary.totalCents) : "Priced by quote"}</span>
        </div>
        {summary.priced && summary.depositCents ? (
          <div className="flex items-baseline justify-between gap-3 text-muted">
            <span>Deposit to secure the date</span>
            <span className="tabular-nums">{money(summary.depositCents)}</span>
          </div>
        ) : null}
      </div>

      {summary.status === "saved" && expires && <p className="text-xs text-muted">Prices held until {expires}.</p>}
      {summary.status === "expired" && <p className="text-xs text-status-pending">{audience === "client" ? "This quote has expired. Open it to see today's prices." : "The client's quote has expired; today's prices may differ."}</p>}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
        {audience === "client" ? (
          <Link href={summary.source === "plan" ? `/portal/events/${eventId}/plan` : `/portal/events/${eventId}/package`} className="text-gold-dim underline">
            {canChange ? "Review or change your package" : "See your package"}
          </Link>
        ) : portalLink ? (
          <Link href={`/portal/events/${eventId}?tab=billing`} className="text-gold-dim underline">
            See it as the client does (Contract &amp; Payments)
          </Link>
        ) : (
          <span className="font-normal text-muted">The client sees this on Overview and under Contract &amp; Payments.</span>
        )}
      </div>
    </GlassCard>
  );
}
