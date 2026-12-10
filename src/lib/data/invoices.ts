import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * QuickBooks invoices linked to a project by hand (migration 0078).
 * QuickBooks stays where invoices are created, edited and paid; the CRM
 * keeps the invoice number, due date, amounts and the QuickBooks pay link so
 * staff and the school's billing contact see them in Contracts & Payments.
 * Linking the same invoice number twice updates it (never duplicates).
 */
export interface EventInvoice {
  id: string;
  event_id: string;
  provider: "quickbooks";
  invoice_number: string;
  purpose: "retainer" | "balance" | "invoice";
  due_date: string | null;
  total_cents: number;
  paid_cents: number;
  pay_url: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export const invoiceBalance = (i: Pick<EventInvoice, "total_cents" | "paid_cents">) => Math.max(0, i.total_cents - i.paid_cents);
export function invoiceStatus(i: Pick<EventInvoice, "total_cents" | "paid_cents" | "due_date">, today = new Date()): "paid" | "partially_paid" | "overdue" | "unpaid" {
  if (i.total_cents > 0 && i.paid_cents >= i.total_cents) return "paid";
  const overdue = !!i.due_date && new Date(`${i.due_date}T23:59:59`).getTime() < today.getTime();
  if (overdue) return "overdue";
  return i.paid_cents > 0 ? "partially_paid" : "unpaid";
}

export async function listEventInvoices(db: SupabaseClient, eventId: string): Promise<(EventInvoice & { balance_cents: number; status: ReturnType<typeof invoiceStatus> })[]> {
  let rows: EventInvoice[] = [];
  try {
    const { data, error } = await db.from("event_invoices").select("*").eq("event_id", eventId).order("created_at");
    if (error) return []; // migration 0078 not run yet
    rows = (data ?? []) as EventInvoice[];
  } catch {
    return [];
  }
  return rows.map((i) => ({ ...i, balance_cents: invoiceBalance(i), status: invoiceStatus(i) }));
}

/** Only QuickBooks' own pages may be used as the pay link. */
export function isQuickBooksUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && /(^|\.)(intuit\.com|quickbooks\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

export interface InvoiceInput {
  invoiceNumber: string;
  purpose?: "retainer" | "balance" | "invoice";
  dueDate?: string | null;
  totalCents: number;
  paidCents?: number;
  payUrl?: string | null;
  note?: string | null;
}

export function validateInvoice(i: InvoiceInput): string | null {
  if (!i.invoiceNumber?.trim() || i.invoiceNumber.trim().length > 40) return "Enter the QuickBooks invoice number.";
  if (!Number.isInteger(i.totalCents) || i.totalCents <= 0) return "Enter the invoice total.";
  if (i.paidCents != null && (!Number.isInteger(i.paidCents) || i.paidCents < 0 || i.paidCents > i.totalCents)) return "Paid can't be more than the total.";
  if (i.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate)) return "Use a real due date.";
  if (i.payUrl && !isQuickBooksUrl(i.payUrl)) return "The pay link must be a QuickBooks link (intuit.com or quickbooks.com).";
  return null;
}

/** Link (or update) a QuickBooks invoice on a project. Same number again = update, never a second row. */
export async function linkInvoice(db: SupabaseClient, eventId: string, input: InvoiceInput, userId: string | null) {
  const row = {
    event_id: eventId,
    provider: "quickbooks" as const,
    invoice_number: input.invoiceNumber.trim(),
    purpose: input.purpose ?? "invoice",
    due_date: input.dueDate || null,
    total_cents: input.totalCents,
    paid_cents: input.paidCents ?? 0,
    pay_url: input.payUrl || null,
    note: input.note?.trim() || null,
    linked_by: userId,
    updated_at: new Date().toISOString()
  };
  const { data, error } = await db.from("event_invoices").upsert(row, { onConflict: "event_id,provider,invoice_number" }).select().single();
  if (error) throw error;
  return data as EventInvoice;
}

/** Retainer received through QuickBooks: paid on invoices marked "retainer" (or any invoice, when none is marked). */
export function quickBooksRetainerPaidCents(invoices: Pick<EventInvoice, "purpose" | "paid_cents">[]): number {
  const marked = invoices.filter((i) => i.purpose === "retainer");
  return (marked.length ? marked : invoices).reduce((n, i) => n + i.paid_cents, 0);
}

/** A project's balance counting what's been paid on linked QuickBooks invoices (so client, admin and billing agree). */
export function withQuickBooksPaid<B extends { totalDueCents: number; paidCents: number; balanceCents: number }>(b: B, invoices: Pick<EventInvoice, "paid_cents">[]): B & { quickBooksPaidCents: number } {
  const qb = invoices.reduce((n, i) => n + i.paid_cents, 0);
  const paid = b.paidCents + qb;
  return { ...b, paidCents: paid, balanceCents: Math.max(b.totalDueCents - paid, 0), quickBooksPaidCents: qb };
}
