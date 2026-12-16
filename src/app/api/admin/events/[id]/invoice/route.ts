import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEventAccess } from "@/lib/require-event-access";
import { errorMessage } from "@/lib/error-message";
import { invoiceView } from "@/lib/invoices/server";
import { describeBalanceRule, parseBalanceRule } from "@/lib/invoices/build";
import { invoiceHeader } from "@/lib/invoices/header";
import { logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

/**
 * The project's invoice for the office and the assigned DJ. Work access on
 * someone else's gig sees no money, so no invoice. canEditRule: the office
 * and the DJ on the gig can set when the balance is due.
 */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  const ownGig = !!access.dj && access.event.dj_id === access.dj.id;
  if (access.work && !ownGig) return NextResponse.json({ money: false });
  try {
    const db = createAdminClient();
    const view = await invoiceView(db, id);
    return NextResponse.json({ money: true, ...view, header: await invoiceHeader(db, id), canEditRule: (access.isAdmin && !access.work) || ownGig });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Set (or clear back to the company default) when this project's balance is due. Office, or the DJ on the gig. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  const ownGig = !!access.dj && access.event.dj_id === access.dj.id;
  if (!((access.isAdmin && !access.work) || ownGig)) return NextResponse.json({ error: "Only the office or the DJ on this event can change when the balance is due." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { balanceRule?: unknown };
  const rule = b.balanceRule === null ? null : parseBalanceRule(b.balanceRule);
  if (b.balanceRule !== null && !rule) return NextResponse.json({ error: "Pick when the balance is due." }, { status: 400 });
  try {
    const db = createAdminClient();
    const current = await invoiceView(db, id);
    if (!current.ready) return NextResponse.json({ error: "Run migration 0086 in Supabase first." }, { status: 503 });
    if (!current.invoice) return NextResponse.json({ error: "There's no invoice yet: set a price or package first." }, { status: 409 });
    const who = ownGig && !access.isAdmin ? `DJ ${access.dj?.display_name ?? ""}`.trim() : (access.user.email ?? "Office");
    const { error } = await db.from("client_invoices").update({ balance_rule: rule, balance_rule_set_by: rule ? who : null, updated_at: new Date().toISOString() }).eq("event_id", id);
    if (error) throw error;
    await logActivity({ actorUserId: access.user.id, actorLabel: who, action: "invoice.balance_due_changed", entityType: "event", entityId: id, eventId: id, metadata: { rule: rule ? describeBalanceRule(rule) : "company default" } });
    const view = await invoiceView(db, id);
    return NextResponse.json({ money: true, ...view, header: await invoiceHeader(db, id), canEditRule: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
