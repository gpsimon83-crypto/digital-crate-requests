"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Printer } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { InvoiceDocument, type InvoiceData } from "./invoice-document";
import { dollars } from "@/lib/invoices/build";

/**
 * The client's bill on the Payments tab: the invoice, and card payment
 * buttons for the deposit and the balance (Stripe). Returns null when there's
 * no invoice yet, so the page can show what it showed before.
 */
export function PortalInvoiceCard({ eventId, canPay, staffPreview = false, onLoaded }: { eventId: string; canPay: boolean; staffPreview?: boolean; onLoaded?: (has: boolean) => void }) {
  const [d, setD] = useState<InvoiceData | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/portal/events/${eventId}/invoice`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: InvoiceData | null) => {
        if (!live) return;
        setD(j);
        onLoaded?.(!!j?.invoice);
      })
      .catch(() => onLoaded?.(false));
    return () => {
      live = false;
    };
  }, [eventId, onLoaded]);
  if (!d?.invoice) return null;
  const inv = d.invoice;
  const issued = inv.status === "issued";
  // Card payments start at $0.50 (Stripe).
  const payDeposit = issued && d.depositOwedCents >= 50 && d.depositOwedCents < d.balanceCents;
  return (
    <GlassCard neon className="flex flex-col gap-4" data-tour="portal-invoice">
      <InvoiceDocument d={d} />
      {!issued && <p className="rounded-[10px] bg-panel px-3 py-2 text-xs text-muted">This invoice follows your package until your agreement is sent. Then it&apos;s locked in with the agreement and you can pay online.</p>}
      {issued && d.balanceCents > 0 && staffPreview && <p className="rounded-[10px] bg-panel px-3 py-2 text-sm text-muted">The client sees Pay buttons here. You&apos;re viewing as staff, so they&apos;re hidden: to test a payment, open the portal in a private window and sign in with the client&apos;s email.</p>}
      {issued && d.balanceCents > 0 && !canPay && !staffPreview && <p className="text-sm text-muted">Payments are made by school staff allowed to sign and pay.</p>}
      {issued && d.balanceCents > 0 && canPay && (
        <div className="flex flex-wrap gap-2" data-tour="portal-invoice-pay">
          {payDeposit && (
            <Link href={`/portal/events/${eventId}/pay?kind=deposit&amount=${d.depositOwedCents}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 font-semibold text-[#1a140b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2">
              <CreditCard size={16} aria-hidden /> Pay deposit ({dollars(d.depositOwedCents)})
            </Link>
          )}
          <Link href={`/portal/events/${eventId}/pay?kind=balance&amount=${d.balanceCents}`} className={payDeposit ? "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-5 font-semibold hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" : "inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 font-semibold text-[#1a140b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"}>
            <CreditCard size={16} aria-hidden /> {d.paidCents > 0 ? "Pay the balance" : "Pay in full"} ({dollars(d.balanceCents)})
          </Link>
        </div>
      )}
      <Link href={`/portal/events/${eventId}/invoice`} target="_blank" className="inline-flex w-fit items-center gap-1 text-sm font-medium text-gold-dim hover:underline">
        <Printer size={14} aria-hidden /> Print or save as PDF
      </Link>
    </GlassCard>
  );
}
