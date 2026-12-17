import { NextRequest, NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/require-event-access";
import { createDraftFromTemplate } from "@/lib/data/contracts";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";
import { STANDARD_AGREEMENT_BODY, STANDARD_AGREEMENT_TITLE } from "@/lib/contracts/standard-agreement";

/** The standard agreement's Library template, added the first time anyone uses it. */
async function standardTemplateId(): Promise<string> {
  const db = createAdminClient();
  const { data } = await db.from("library_items").select("id").eq("category", "contract_template").eq("title", STANDARD_AGREEMENT_TITLE).limit(1);
  const found = (data ?? [])[0] as { id: string } | undefined;
  if (found) return found.id;
  const { data: made, error } = await db
    .from("library_items")
    .insert({ category: "contract_template", title: STANDARD_AGREEMENT_TITLE, description: "Starting agreement with every section; edit the wording here.", body: STANDARD_AGREEMENT_BODY })
    .select("id")
    .single();
  if (error) throw error;
  return (made as { id: string }).id;
}

/**
 * Draft an agreement for this project, from a Library template or the
 * standard agreement. The office, Work access, or the DJ on the event.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  const { templateId, standard } = (await req.json().catch(() => ({}))) as { templateId?: string; standard?: boolean };
  if (!templateId && !standard) return NextResponse.json({ error: "Pick a template, or use the standard agreement." }, { status: 400 });

  try {
    const tpl = standard ? await standardTemplateId() : templateId!;
    const contract = await createDraftFromTemplate(id, tpl, req.nextUrl.origin);
    await logActivity({
      actorUserId: access.user.id,
      actorLabel: access.isAdmin ? (access.user.email ?? "Office") : `DJ ${access.dj?.display_name ?? ""}`.trim(),
      action: "contract.drafted",
      entityType: "contract",
      entityId: contract.id,
      eventId: id
    });
    return NextResponse.json({ contract });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
