import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/require-admin";
import { accountRole, isSecurityAdminRole } from "@/lib/roles";
import { errorMessage } from "@/lib/error-message";
import { stripFace, validFace } from "@/lib/photo-face";
import { photoUpdateWithFace } from "@/lib/data/dj-photo-face";

/**
 * Centers an existing DJ photo on the face found in the browser (Manage DJs →
 * Center photos on faces). Owners and admins only. Only changes the framing:
 * the photo itself stays the same.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const {
    data: { user }
  } = await (await createClient()).auth.getUser();
  if (!user || !isSecurityAdminRole(accountRole(user))) return NextResponse.json({ error: "Only an owner or admin can do this." }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const face = validFace(body.face);
  if (!face) return NextResponse.json({ error: "No face position given." }, { status: 400 });
  try {
    const db = createAdminClient();
    const { data: dj } = await db.from("djs").select("photo_url").eq("id", id).maybeSingle();
    if (!dj?.photo_url) return NextResponse.json({ error: "This DJ has no photo." }, { status: 404 });
    const update = await photoUpdateWithFace(db, id, stripFace(dj.photo_url), face);
    const { error } = await db.from("djs").update(update).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true, photo_url: update.photo_url });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
