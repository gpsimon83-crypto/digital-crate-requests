"use client";

import { useState } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { IssuedQuotes, QuickBooksInvoices, type IssuedQuote, type LinkedInvoice } from "@/components/project/billing-records";

/**
 * Booking & Billing (Contract & Payments): every issued quote with the
 * current one marked, linked QuickBooks invoices (for those who can pay),
 * and for schools the billing contact and purchase order number.
 */
export function PortalBillingPanel({
  eventId,
  quotes,
  invoices,
  canSeeInvoices,
  school,
  billingContact,
  poNumber,
  onSaved
}: {
  eventId: string;
  quotes: IssuedQuote[];
  invoices: LinkedInvoice[];
  canSeeInvoices: boolean;
  school: boolean;
  billingContact: { name?: string; email?: string; phone?: string } | null;
  poNumber: string | null;
  onSaved: () => void;
}) {
  const [bc, setBc] = useState({ name: billingContact?.name ?? "", email: billingContact?.email ?? "", phone: billingContact?.phone ?? "" });
  const [po, setPo] = useState(poNumber ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("saving");
    setError(null);
    const r = await fetch(`/api/portal/events/${eventId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ billingContact: bc, poNumber: po }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setState("error");
      setError(j.error || "Couldn't save.");
      return;
    }
    setState("saved");
    onSaved();
  }

  const input = "w-full rounded-[10px] border border-border bg-panel px-3 py-2.5 text-sm focus:border-gold focus:outline-none";
  if (!quotes.length && !(canSeeInvoices && invoices.length) && !school) return null;
  return (
    <div className="flex flex-col gap-4" data-tour="portal-billing-records">
      {quotes.length > 0 && (
        <GlassCard>
          <IssuedQuotes quotes={quotes} />
        </GlassCard>
      )}
      {canSeeInvoices && invoices.length > 0 && (
        <GlassCard className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Invoices</h3>
          <QuickBooksInvoices invoices={invoices} />
          <p className="text-xs text-muted">Invoices are paid in QuickBooks; what&apos;s paid shows here once Digital Crate DJs records it.</p>
        </GlassCard>
      )}
      {school && (
        <GlassCard className="flex flex-col gap-3" data-tour="portal-billing-contact">
          <div>
            <h3 className="text-sm font-semibold">Billing contact &amp; purchase order</h3>
            <p className="text-xs text-muted">Who pays for the dance, and your purchase order number if your school uses one.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs">
              Name
              <input className={input} value={bc.name} onChange={(e) => (setBc({ ...bc, name: e.target.value }), setState("idle"))} autoComplete="name" />
            </label>
            <label className="text-xs">
              Email
              <input type="email" className={input} value={bc.email} onChange={(e) => (setBc({ ...bc, email: e.target.value }), setState("idle"))} autoComplete="email" />
            </label>
            <label className="text-xs">
              Phone
              <input type="tel" className={input} value={bc.phone} onChange={(e) => (setBc({ ...bc, phone: e.target.value }), setState("idle"))} autoComplete="tel" />
            </label>
            <label className="text-xs sm:col-span-1">
              Purchase order number
              <input className={input} value={po} onChange={(e) => (setPo(e.target.value), setState("idle"))} placeholder="Optional" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void save()} disabled={state === "saving"} className="min-h-10 rounded-full bg-gold px-5 text-sm font-semibold text-[var(--on-gold)] disabled:opacity-50">
              {state === "saving" ? "Saving…" : "Save"}
            </button>
            <span role="status" className={state === "error" ? "text-sm text-status-declined" : "text-sm text-muted"}>
              {state === "saved" ? "Saved. Digital Crate DJs sees this now." : state === "error" ? error : "A purchase order doesn't replace the retainer: your date is locked in once the contract is signed and the retainer is received."}
            </span>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
