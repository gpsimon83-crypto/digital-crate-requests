import { NextRequest, NextResponse } from "next/server";
import { requireWork } from "@/lib/require-work";
import { sendContract, voidContract, updateDraftBody, agreementOutOfDate, type ContractRow, type InvoiceSnapshot } from "@/lib/data/contracts";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";

/** Does this draft still match the project's invoice? (Contracts card warning.) */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireWork();
  if (denied) return denied;
  const { id } = await params;
  try {
    const { data } = await createAdminClient().from("contracts").select("*").eq("id", id).maybeSingle();
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ outOfDate: await agreementOutOfDate(data as ContractRow & { invoice_snapshot?: InvoiceSnapshot | null }) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireWork();
  if (denied) return denied;

  const { id } = await params;
  const { action, body, reason, force } = (await req.json()) as { action?: "send" | "void" | "edit"; body?: string; reason?: string; force?: boolean };

  try {
    if (action === "send") {
      const contract = await sendContract(id, force === true);
      await logActivity({ action: "contract.sent", entityType: "contract", entityId: id, eventId: contract.event_id });
      return NextResponse.json({ contract });
    }
    if (action === "void") {
      const contract = await voidContract(id, reason);
      await logActivity({ action: "contract.voided", entityType: "contract", entityId: id, eventId: contract.event_id, metadata: { reason } });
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
