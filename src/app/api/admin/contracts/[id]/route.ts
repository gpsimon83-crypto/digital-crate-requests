import { NextRequest, NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/require-event-access";
import { sendContract, voidContract, updateDraftBody, agreementOutOfDate, type ContractRow, type InvoiceSnapshot } from "@/lib/data/contracts";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";

/** Does this draft still match the project's invoice? (Contracts card warning.) */
/** The office, Work access, or the DJ on this contract's event. */
async function contractAccess(contractId: string) {
  const { data } = await createAdminClient().from("contracts").select("*").eq("id", contractId).maybeSingle();
  if (!data) return { denied: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const access = await requireEventAccess((data as { event_id: string }).event_id, { allowWork: true });
  if (!access.authorized) return { denied: NextResponse.json({ error: access.error }, { status: access.status }) };
  return { contract: data as ContractRow & { invoice_snapshot?: InvoiceSnapshot | null }, access };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await contractAccess(id);
    if (found.denied) return found.denied;
    const data = found.contract;
    return NextResponse.json({ outOfDate: await agreementOutOfDate(data as ContractRow & { invoice_snapshot?: InvoiceSnapshot | null }) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await contractAccess(id);
  if (found.denied) return found.denied;
  const actor = { actorUserId: found.access.user.id, actorLabel: found.access.isAdmin ? (found.access.user.email ?? "Office") : `DJ ${found.access.dj?.display_name ?? ""}`.trim() };
  const { action, body, reason, force } = (await req.json()) as { action?: "send" | "void" | "edit"; body?: string; reason?: string; force?: boolean };

  try {
    if (action === "send") {
      const contract = await sendContract(id, force === true);
      await logActivity({ ...actor, action: "contract.sent", entityType: "contract", entityId: id, eventId: contract.event_id });
      return NextResponse.json({ contract });
    }
    if (action === "void") {
      const contract = await voidContract(id, reason);
      await logActivity({ ...actor, action: "contract.voided", entityType: "contract", entityId: id, eventId: contract.event_id, metadata: { reason } });
      return NextResponse.json({ contract });
    }
    if (action === "edit") {
      if (!body?.trim()) return NextResponse.json({ error: "Body is required" }, { status: 400 });
      const contract = await updateDraftBody(id, body.trim());
      return NextResponse.json({ contract });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && (err as Error & { requiresForce?: boolean }).requiresForce) {
      return NextResponse.json({ error: err.message, requiresForce: true }, { status: 409 });
    }
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
