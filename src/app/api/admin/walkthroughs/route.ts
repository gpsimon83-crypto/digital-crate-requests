import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/require-admin";
import { accountRole, isSecurityAdminRole } from "@/lib/roles";
import { DJ_WALKTHROUGHS } from "@/lib/dj-walkthroughs";
import { KNOWN_IDS, listSends, missingTable, notifyDjs, sendWalkthrough, sentTo, stopWalkthrough } from "@/lib/data/dj-walkthroughs";
import { errorMessage } from "@/lib/error-message";

const UUID = /^[0-9a-f-]{36}$/i;
const NOT_READY = "Run supabase/migrations/0072_dj_walkthroughs.sql in Supabase first.";

/** Owners and admins send and stop walkthroughs; any staff can look. */
async function ownerOrAdmin(): Promise<{ userId: string } | NextResponse> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const {
    data: { user }
  } = await (await createClient()).auth.getUser();
  if (!user || !isSecurityAdminRole(accountRole(user))) return NextResponse.json({ error: "Only an owner or admin can send walkthroughs." }, { status: 403 });
  return { userId: user.id };
}

/** Every DJ walkthrough, who it was sent to, and how far each DJ got. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const db = createAdminClient();
    const { data: djRows, error } = await db.from("djs").select("id, display_name, auth_user_id, photo_url").order("display_name");
    if (error) throw error;
    const djs = (djRows ?? []).map((d) => ({ id: d.id as string, name: d.display_name as string, hasLogin: !!d.auth_user_id, photo: (d.photo_url as string | null) ?? null }));
    const { ready, sends, progress } = await listSends(db);
    const walkthroughs = DJ_WALKTHROUGHS.map((w) => {
      const send = sends.find((s) => s.tour_id === w.id) ?? null;
      const people = send
        ? djs
            .filter((d) => d.hasLogin && sentTo(send, d.id))
            .map((d) => ({ id: d.id, name: d.name, status: progress.find((p) => p.dj_id === d.id && p.tour_id === w.id)?.status ?? "new" }))
        : [];
      return { ...w, send, people };
    });
    return NextResponse.json({ ready, walkthroughs, djs }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Send (or re-send to a new audience): { tourId, audience: "all" | "some", djIds? }. */
export async function POST(req: NextRequest) {
  const actor = await ownerOrAdmin();
  if (actor instanceof NextResponse) return actor;
  const b = (await req.json().catch(() => ({}))) as { tourId?: unknown; audience?: unknown; djIds?: unknown };
  const tourId = typeof b.tourId === "string" ? b.tourId : "";
  if (!KNOWN_IDS.has(tourId)) return NextResponse.json({ error: "Unknown walkthrough." }, { status: 400 });
  const audience = b.audience === "some" ? "some" : b.audience === "all" ? "all" : null;
  if (!audience) return NextResponse.json({ error: "Choose all DJs or some." }, { status: 400 });
  const djIds = Array.isArray(b.djIds) ? [...new Set(b.djIds.filter((x): x is string => typeof x === "string" && UUID.test(x)))] : [];
  if (audience === "some" && !djIds.length) return NextResponse.json({ error: "Pick at least one DJ." }, { status: 400 });
  try {
    const db = createAdminClient();
    let ids = djIds;
    if (audience === "some") {
      const { data } = await db.from("djs").select("id").in("id", djIds);
      ids = ((data ?? []) as { id: string }[]).map((d) => d.id);
      if (!ids.length) return NextResponse.json({ error: "Those DJs weren't found." }, { status: 400 });
    }
    await sendWalkthrough(db, tourId, audience, ids, actor.userId);
    await notifyDjs(db, tourId, audience, ids);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (missingTable(err)) return NextResponse.json({ error: NOT_READY }, { status: 503 });
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Stop sending: DJs who haven't started it no longer get it. ?tourId= */
export async function DELETE(req: NextRequest) {
  const actor = await ownerOrAdmin();
  if (actor instanceof NextResponse) return actor;
  const tourId = req.nextUrl.searchParams.get("tourId") ?? "";
  if (!KNOWN_IDS.has(tourId)) return NextResponse.json({ error: "Unknown walkthrough." }, { status: 400 });
  try {
    await stopWalkthrough(createAdminClient(), tourId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (missingTable(err)) return NextResponse.json({ error: NOT_READY }, { status: 503 });
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
