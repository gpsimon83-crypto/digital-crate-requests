"use client";

import { useState } from "react";
import { ExternalLink, FileText, Receipt } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";

export interface IssuedQuote {
  id: string;
  number: number;
  title: string;
  status: "draft" | "sent" | "signed" | "void";
  sentAt: string | null;
  signedAt: string | null;
  voidedAt: string | null;
  current: boolean;
  amount: number | null;
  deposit: number | null;
  packageName: string | null;
  event: { starts_at: string | null; ends_at: string | null; timezone: string | null; venue: string | null; guests: number | null } | null;
}

export interface LinkedInvoice {
  id: string;
  invoice_number: string;
  purpose: "retainer" | "balance" | "invoice";
  due_date: string | null;
  total_cents: number;
  paid_cents: number;
  balance_cents: number;
  status: "paid" | "partially_paid" | "overdue" | "unpaid";
  pay_url: string | null;
  note: string | null;
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const cents = (c: number) => usd(c / 100);
const day = (iso: string | null, tz?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { timeZone: tz ?? undefined, month: "short", day: "numeric", year: "numeric" }) : "—");
const time = (iso: string | null, tz?: string | null) => (iso ? new Date(iso).toLocaleTimeString(undefined, { timeZone: tz ?? undefined, hour: "numeric", minute: "2-digit" }) : "");

/** Every quote issued on the project: the current one first and marked; earlier ones keep the terms they were issued with. */
export function IssuedQuotes({ quotes }: { quotes: IssuedQuote[] }) {
  const [showOld, setShowOld] = useState(false);
  if (!quotes.length) return null;
  const current = quotes.find((q) => q.current) ?? null;
  const older = quotes.filter((q) => !q.current);
  const row = (q: IssuedQuote) => (
    <li key={q.id} className={cn("rounded-[12px] border p-3", q.current ? "border-gold bg-gold/5" : "border-border opacity-80")}>
      <div className="flex flex-wrap items-center gap-2">
        <FileText size={15} className="text-gold" aria-hidden />
        <span className="text-sm font-semibold">Quote {q.number}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", q.current ? "bg-gold text-[var(--on-gold)]" : "bg-panel text-muted")}>
          {q.current ? (q.status === "signed" ? "Current · signed" : "Current") : q.status === "void" ? "Replaced (voided)" : "Replaced"}
        </span>
        <span className="text-xs text-muted">Issued {day(q.sentAt)}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Package</dt>
          <dd>{q.packageName ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Price</dt>
          <dd className="font-medium">{q.amount != null ? usd(q.amount) : "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Retainer</dt>
          <dd>{q.deposit != null ? usd(q.deposit) : "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">Date</dt>
          <dd>
            {day(q.event?.starts_at ?? null, q.event?.timezone)} {time(q.event?.starts_at ?? null, q.event?.timezone)}
            {q.event?.ends_at ? `–${time(q.event.ends_at, q.event.timezone)}` : ""}
          </dd>
        </div>
      </dl>
      {q.event?.venue && <p className="mt-1 text-xs text-muted">{q.event.venue}{q.event.guests ? ` · ${q.event.guests} guests` : ""}</p>}
    </li>
  );
  return (
    <section aria-labelledby="quotes-h" className="flex flex-col gap-2" data-tour="billing-quotes">
      <h3 id="quotes-h" className="text-sm font-semibold">Quotes</h3>
      <ul className="flex flex-col gap-2">{current ? row(current) : <li className="text-sm text-muted">No current quote. Earlier quotes are below.</li>}</ul>
      {older.length > 0 && (
        <>
          <button type="button" onClick={() => setShowOld((v) => !v)} aria-expanded={showOld} className="w-fit text-xs text-gold underline">
            {showOld ? "Hide" : "Show"} earlier quotes ({older.length})
          </button>
          {showOld && <ul className="flex flex-col gap-2">{older.map(row)}</ul>}
        </>
      )}
    </section>
  );
}

const STATUS: Record<LinkedInvoice["status"], { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-status-approved/15 text-status-approved" },
  partially_paid: { label: "Partially paid", cls: "bg-gold/15 text-gold" },
  overdue: { label: "Overdue", cls: "bg-status-declined/15 text-status-declined" },
  unpaid: { label: "Unpaid", cls: "bg-panel text-muted" }
};

/** QuickBooks invoices on the project: number, due date, balance and "View & Pay in QuickBooks". */
export function QuickBooksInvoices({ invoices, emptyText }: { invoices: LinkedInvoice[]; emptyText?: string }) {
  if (!invoices.length) return emptyText ? <p className="text-sm text-muted">{emptyText}</p> : null;
  return (
    <ul className="flex flex-col gap-2" data-tour="billing-qb-invoices">
      {invoices.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-border p-3">
          <Receipt size={16} className="text-gold" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              Invoice {i.invoice_number}
              <span className="ml-2 text-xs font-normal capitalize text-muted">{i.purpose === "invoice" ? "" : i.purpose}</span>
            </p>
            <p className="text-xs text-muted">
              Due {i.due_date ? new Date(`${i.due_date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"} · Total {cents(i.total_cents)} · Paid {cents(i.paid_cents)} ·{" "}
              <span className="font-medium text-foreground">Balance {cents(i.balance_cents)}</span>
            </p>
          </div>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS[i.status].cls)}>{STATUS[i.status].label}</span>
          {i.pay_url && i.balance_cents > 0 && (
            <a href={i.pay_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-gold px-4 text-sm font-semibold text-[var(--on-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              View &amp; Pay in QuickBooks <ExternalLink size={13} aria-hidden />
            </a>
          )}
          {i.pay_url && i.balance_cents === 0 && (
            <a href={i.pay_url} target="_blank" rel="noopener noreferrer" className="text-xs text-gold underline">
              View in QuickBooks
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Staff: link a QuickBooks invoice (or update one by entering the same number). */
export function LinkInvoiceForm({ eventId, onSaved }: { eventId: string; onSaved: () => void }) {
  const [f, setF] = useState({ invoiceNumber: "", purpose: "retainer", dueDate: "", total: "", paid: "", payUrl: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toCents = (v: string) => Math.round(Number(v.replace(/[$,]/g, "")) * 100);
  async function save() {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/admin/events/${eventId}/invoices`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceNumber: f.invoiceNumber, purpose: f.purpose, dueDate: f.dueDate || null, totalCents: toCents(f.total), paidCents: f.paid ? toCents(f.paid) : 0, payUrl: f.payUrl || null })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error || "Couldn't link the invoice.");
    setF({ invoiceNumber: "", purpose: "retainer", dueDate: "", total: "", paid: "", payUrl: "" });
    onSaved();
  }
  const input = "w-full rounded-[10px] border border-border bg-panel px-3 py-2 text-sm focus:border-gold focus:outline-none";
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-dashed border-border p-3" data-tour="billing-link-invoice">
      <p className="text-xs text-muted">Create and edit the invoice in QuickBooks, then link it here. Enter the same invoice number again to update what&apos;s been paid.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs">
          Invoice number
          <input className={input} value={f.invoiceNumber} onChange={(e) => setF({ ...f, invoiceNumber: e.target.value })} placeholder="1042" />
        </label>
        <label className="text-xs">
          For
          <select className={input} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })}>
            <option value="retainer">Retainer</option>
            <option value="balance">Balance</option>
            <option value="invoice">Whole amount</option>
          </select>
        </label>
        <label className="text-xs">
          Due date
          <input type="date" className={input} value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </label>
        <label className="text-xs">
          Total ($)
          <input inputMode="decimal" className={input} value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} placeholder="300" />
        </label>
        <label className="text-xs">
          Paid so far ($)
          <input inputMode="decimal" className={input} value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} placeholder="0" />
        </label>
        <label className="text-xs">
          QuickBooks pay link
          <input className={input} value={f.payUrl} onChange={(e) => setF({ ...f, payUrl: e.target.value })} placeholder="https://connect.intuit.com/…" />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-status-declined">{error}</p>}
      <button type="button" onClick={() => void save()} disabled={busy} className="w-fit rounded-full bg-gold px-4 py-1.5 text-sm font-semibold text-[var(--on-gold)] disabled:opacity-50">
        {busy ? "Saving…" : "Link invoice"}
      </button>
    </div>
  );
}

/** Staff card on the project: quotes, linked QuickBooks invoices and the link form. */
export function ProjectBillingRecords({ eventId, quotes, invoices, ready, onChanged }: { eventId: string; quotes: IssuedQuote[]; invoices: LinkedInvoice[]; ready: boolean; onChanged: () => void }) {
  return (
    <GlassCard className="flex flex-col gap-4" data-tour="project-billing-records">
      <IssuedQuotes quotes={quotes} />
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">QuickBooks invoices</h3>
        <QuickBooksInvoices invoices={invoices} emptyText="No QuickBooks invoice linked yet." />
        {ready ? <LinkInvoiceForm eventId={eventId} onSaved={onChanged} /> : <p className="text-xs text-muted">Run migration 0078 to link QuickBooks invoices.</p>}
      </section>
    </GlassCard>
  );
}
