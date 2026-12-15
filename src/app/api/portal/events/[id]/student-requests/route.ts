import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import { liveRequestsEligible } from "@/lib/school/events";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";

/**
 * School event → Music & Requests → "Student song requests" switch. The
 * school (the client, its advisor or billing contact) turns the student
 * link and dance code on or off. It's the same pause the DJ uses on the
 * night (events.guest_request_settings.requestsPaused), so either side
 * can open or close requests and both see the same state.
 *
 * Only for a confirmed dance whose package includes live requests: the
 * request page and /api/requests/create-intent refuse requests otherwise.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { open?: unknown };
  if (typeof body.open !== "boolean") return NextResponse.json({ error: "Say whether requests should be on or off." }, { status: 400 });

  try {
    const actor = await getPortalActor(user.id, id);
    if (!actor) return NextResponse.json({ error: "Only the school's own login can change this. Staff can pause requests from the DJ dashboard." }, { status: 403 });
    const event = await getClientEvent(actor.client.id, id);
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    const db = createAdminClient();
    if (!(await isSchoolEvent(db, event))) return NextResponse.json({ error: "Student requests are for school dances." }, { status: 400 });

    const { data: row, error } = await db.from("events").select("status, entitlements, guest_request_settings").eq("id", id).maybeSingle();
    if (error || !row) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (!liveRequestsEligible({ status: row.status as string | null, entitlements: row.entitlements })) {
      return NextResponse.json({ error: "Student requests turn on once your date is secured with a package that includes them." }, { status: 409 });
    }

    const settings = { ...((row.guest_request_settings ?? {}) as Record<string, unknown>), requestsPaused: !body.open };
    const { error: upErr } = await db.from("events").update({ guest_request_settings: settings }).eq("id", id);
    if (upErr) throw upErr;
    await logActivity({
      actorUserId: user.id,
      actorLabel: actor.actingAs?.label ?? user.email ?? "Client",
      action: body.open ? "student_requests_opened" : "student_requests_paused",
      entityType: "event",
      entityId: id,
      eventId: id,
      metadata: { via: "client_portal" }
    });
    return NextResponse.json({ ok: true, open: body.open });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
