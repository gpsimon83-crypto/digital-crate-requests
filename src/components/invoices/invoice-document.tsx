"use client";

import { cn } from "@/lib/utils";
import { dollars, type BalanceRule, type InvoiceLine } from "@/lib/invoices/build";

export interface InvoiceData {
  ready: boolean;
  invoice: {
    number: string;
    revision: number;
    status: "draft" | "issued";
    lines: InvoiceLine[];
    total_cents: number;
    deposit_cents: number;
    package_name: string | null;
    package_hours: number | null;
    includes: string[];
    balance_rule_set_by: string | null;
    issued_at: string | null;
    updated_at: string;
  } | null;
  paidCents: number;
  balanceCents: number;
  depositOwedCents: number;
  payStatus: "paid" | "deposit_paid" | "partially_paid" | "unpaid" | null;
  rule: BalanceRule;
  ruleIsDefault: boolean;
  ruleText: string;
  balanceDueDate: string | null;
  balanceDueText: string;
  signedAt: string | null;
  agreementStatus: string | null;
  header: { title: string | null; eventType: string | null; eventCode: string | null; eventDate: string | null; venue: string | null; billTo: string | null; billToEmail: string | null } | null;
}

export const PAY_STATUS: Record<NonNullable<InvoiceData["payStatus"]>, { label: string; cls: string }> = {
  paid: { label: "Paid in full", cls: "bg-status-approved/15 text-status-approved" },
  deposit_paid: { label: "Deposit paid", cls: "bg-gold/15 text-gold-dim" },
  partially_paid: { label: "Partly paid", cls: "bg-gold/15 text-gold-dim" },
  unpaid: { label: "Unpaid", cls: "bg-panel text-muted" }
};

export function invoiceStateLine(d: InvoiceData): string {
  const inv = d.invoice;
  if (!inv) return "";
  if (inv.status === "issued") {
    const when = inv.issued_at ? new Date(inv.issued_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
    return d.agreementStatus === "signed" ? `Locked by the signed agreement${when ? ` (issued ${when})` : ""}.` : `Issued with the agreement${when ? ` on ${when}` : ""}. The price is locked until it's signed or voided.`;
  }
  return "Draft: follows the package and price until the agreement is sent, then locks.";
}

/** The invoice itself: who, what, lines, totals, deposit and balance due. Used in the portal, on the project and printed. */
export function InvoiceDocument({ d, compact = false }: { d: InvoiceData; compact?: boolean }) {
  const inv = d.invoice;
  if (!inv) return null;
  const h = d.header;
  const pay = d.payStatus ? PAY_STATUS[d.payStatus] : null;
  return (
    <div className="flex flex-col gap-4 text-sm" data-tour="invoice-document">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Invoice</p>
          <p className="font-display text-2xl leading-tight">{inv.number}</p>
          {inv.revision > 1 && <p className="text-xs text-muted">Revision {inv.revision}</p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          {pay && <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", pay.cls)}>{pay.label}</span>}
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", inv.status === "issued" ? "bg-foreground text-background" : "bg-panel text-muted")}>{inv.status === "issued" ? "Issued" : "Draft"}</span>
        </div>
      </div>

      {!compact && h && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Bill to</p>
            <p className="font-semibold">{h.billTo ?? "—"}</p>
            {h.billToEmail && <p className="text-muted">{h.billToEmail}</p>}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Event</p>
            <p className="font-semibold">{h.title ?? h.eventType ?? "Your event"}</p>
            <p className="text-muted">{[h.eventDate, h.venue].filter(Boolean).join(" · ") || "Date to be set"}</p>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-[10px] border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Invoice lines</caption>
          <thead className="bg-panel text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-semibold">Item</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i} className="border-t border-border align-top">
                <td className="px-3 py-2">
                  <span className={cn(l.kind === "package" || l.kind === "service" ? "font-semibold" : "", l.kind === "included" && "text-muted")}>{l.name}</span>
                  {l.kind === "package" && inv.package_hours != null && <span className="text-muted"> · {inv.package_hours} hours</span>}
                  {l.detail && l.kind !== "included" && <span className="block text-xs text-muted">{l.detail}</span>}
                  {l.kind === "package" && !compact && inv.includes.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-xs text-muted">
                      {inv.includes.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{l.kind === "included" ? <span className="text-muted">Included</span> : dollars(l.cents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-foreground/20 font-semibold">
              <th scope="row" className="px-3 py-2 text-left">Total</th>
              <td className="px-3 py-2 text-right tabular-nums">{dollars(inv.total_cents)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <dl className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-[10px] bg-panel px-3 py-2">
          <dt className="text-xs text-muted">Deposit</dt>
          <dd className="font-semibold tabular-nums">{inv.deposit_cents > 0 ? dollars(inv.deposit_cents) : "None"}</dd>
          {inv.deposit_cents > 0 && <dd className="text-xs text-muted">{d.depositOwedCents > 0 ? "Due when the agreement is signed" : "Received"}</dd>}
        </div>
        <div className="rounded-[10px] bg-panel px-3 py-2">
          <dt className="text-xs text-muted">Balance due</dt>
          <dd className="font-semibold tabular-nums">{dollars(d.balanceCents)}</dd>
          <dd className="text-xs text-muted">{d.balanceCents > 0 ? `Due ${d.balanceDueDate ? d.balanceDueText : d.ruleText}` : "Nothing left to pay"}</dd>
        </div>
      </dl>
      {d.paidCents > 0 && <p className="text-xs text-muted">Paid so far: <span className="font-semibold text-foreground">{dollars(d.paidCents)}</span></p>}
    </div>
  );
}
