import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/error-message";
import { linkInvoice, listEventInvoices, validateInvoice, type InvoiceInput } from "@/lib/data/invoices";
import { logActivity } from "@/lib/activity";

type Params = { params: Promise<{ id: string }> };

/** QuickBooks invoices linked to this project (staff with money access). */
export async function GET(_req: NextRequest, { params }: Params) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const db = createAdminClient();
  const probe = await db.from("event_invoices").select("id").limit(1);
  return NextResponse.json({ invoices: await listEventInvoices(db, id), ready: !probe.error });
}

/** Link a QuickBooks invoice, or update one already linked (same number). Never creates the invoice in QuickBooks. */
export async function POST(req: NextRequest, { params }: Params) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as Partial<InvoiceInput>;
  const input: InvoiceInput = {
    invoiceNumber: String(b.invoiceNumber ?? ""),
    purpose: b.purpose === "retainer" || b.purpose === "balance" ? b.purpose : "invoice",
    dueDate: b.dueDate ? String(b.dueDate) : null,
    totalCents: Number(b.totalCents),
    paidCents: b.paidCents == null ? 0 : Number(b.paidCents),
    payUrl: b.payUrl ? String(b.payUrl).trim() : null,
    note: b.note ? String(b.note) : null
  };
  const problem = validateInvoice(input);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("id").eq("id", id).maybeSingle();
    if (!ev) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const { data: u } = await (await createClient()).auth.getUser();
    const invoice = await linkInvoice(db, id, input, u.user?.id ?? null);
    await logActivity({ actorUserId: u.user?.id ?? null, actorLabel: u.user?.email ?? null, action: "invoice.linked", entityType: "event", entityId: id, eventId: id, metadata: { invoice: input.invoiceNumber, total: input.totalCents, paid: input.paidCents } });
    // A retainer recorded paid in QuickBooks confirms an online booking whose agreement is signed.
    try {
      const { finalizeReservation } = await import("@/lib/plan/server");
      await finalizeReservation(db, id);
    } catch (err) {
      console.error("plan finalize after invoice update failed", id, err);
    }
    return NextResponse.json({ invoice });
  } catch (err) {
    const msg = errorMessage(err);
    if (/event_invoices/.test(msg)) return NextResponse.json({ error: "Run migration 0078 in Supabase first, then try again." }, { status: 503 });
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}

/** Unlink (the invoice stays in QuickBooks). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const invoiceId = req.nextUrl.searchParams.get("invoiceId");
  if (!invoiceId) return NextResponse.json({ error: "Which invoice?" }, { status: 400 });
  const { error } = await createAdminClient().from("event_invoices").delete().eq("id", invoiceId).eq("event_id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 503 });
  return NextResponse.json({ ok: true });
}
