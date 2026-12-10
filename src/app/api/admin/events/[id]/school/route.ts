import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaffUser } from "@/lib/comm/server";
import { errorMessage } from "@/lib/error-message";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { liveRequestsEligible, normalizeEntitlements } from "@/lib/school/events";
import { logActivity } from "@/lib/activity";

type Params = { params: Promise<{ id: string }> };

/** A school dance's package, live-request entitlement and whether QR requests are open. { school: false } for other events. */
export async function GET(_req: NextRequest, { params }: Params) {
  const staff = await requireStaffUser();
  if (staff instanceof NextResponse) return staff;
  const { id } = await params;
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("id, status, venue_id, event_category, package_snapshot, starts_at, ends_at, title, client_id, clients(first_name, last_name, email, phone)").eq("id", id).maybeSingle();
    const roomRow = await db.from("events").select("room").eq("id", id).maybeSingle();
    if (!ev) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!(await isSchoolEvent(db, ev))) return NextResponse.json({ school: false });
    const ent = await db.from("events").select("entitlements").eq("id", id).maybeSingle();
    const entitlements = normalizeEntitlements(ent.error ? null : ent.data?.entitlements);
    const snap = ev.package_snapshot as { name?: string; entitlements?: { live_requests?: boolean } } | null;
    const client = (Array.isArray(ev.clients) ? ev.clients[0] : ev.clients) as { first_name: string | null; last_name: string | null; email: string | null; phone: string | null } | null;
    return NextResponse.json({
      school: true,
      ready: !ent.error,
      status: ev.status,
      packageName: snap?.name ?? null,
      packageIncludesLive: snap?.entitlements?.live_requests === true,
      liveRequests: entitlements.live_requests,
      liveOpen: !ent.error && liveRequestsEligible({ status: ev.status, entitlements: ent.data?.entitlements }),
      title: ev.title,
      room: roomRow.error ? null : ((roomRow.data as { room?: string | null } | null)?.room ?? null),
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      client: client ? { name: [client.first_name, client.last_name].filter(Boolean).join(" "), email: client.email, phone: client.phone } : null
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Turn live QR requests on or off for this dance (overrides what the package came with). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const staff = await requireStaffUser();
  if (staff instanceof NextResponse) return staff;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { liveRequests?: unknown; room?: unknown };
  // The room or space at the school (migration 0078).
  if (b.room !== undefined) {
    const room = String(b.room ?? "").trim().slice(0, 80) || null;
    const { error } = await createAdminClient().from("events").update({ room }).eq("id", id);
    if (error) return NextResponse.json({ error: /room/.test(error.message) ? "Run migration 0078 in Supabase first, then try again." : error.message }, { status: 503 });
    if (typeof b.liveRequests !== "boolean") return NextResponse.json({ ok: true, room });
  }
  if (typeof b.liveRequests !== "boolean") return NextResponse.json({ error: "liveRequests must be true or false" }, { status: 400 });
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("id, venue_id, event_category").eq("id", id).maybeSingle();
    if (!ev) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!(await isSchoolEvent(db, ev))) return NextResponse.json({ error: "Only school dances have live-request packages." }, { status: 400 });
    const { error } = await db.from("events").update({ entitlements: { live_requests: b.liveRequests } }).eq("id", id);
    if (error) {
      if (/entitlements/.test(error.message)) return NextResponse.json({ error: "Run migration 0074 in Supabase first, then try again." }, { status: 503 });
      throw error;
    }
    await logActivity({ actorUserId: staff.userId, actorLabel: staff.email, action: b.liveRequests ? "school.live_requests_on" : "school.live_requests_off", entityType: "event", entityId: id, eventId: id, metadata: {} });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
