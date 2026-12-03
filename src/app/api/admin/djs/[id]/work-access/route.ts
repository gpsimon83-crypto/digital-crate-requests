import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/require-admin";
import { accountRole, isSecurityAdminRole, isStaffRole } from "@/lib/roles";
import { hasWorkAccess, WORK_ACCESS_FLAG } from "@/lib/work-access";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";

type P = { params: Promise<{ id: string }> };

/** The DJ's login, if they have one. */
async function djLogin(id: string) {
  const db = createAdminClient();
  const { data: dj, error } = await db.from("djs").select("id, display_name, auth_user_id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!dj) return { dj: null, user: null };
  if (!dj.auth_user_id) return { dj, user: null };
  const { data } = await db.auth.admin.getUserById(dj.auth_user_id as string);
  return { dj, user: data?.user ?? null };
}

/** Whether this DJ has Work access (lib/work-access), and whether it can be given. */
export async function GET(_req: NextRequest, { params }: P) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  try {
    const { dj, user } = await djLogin(id);
    if (!dj) return NextResponse.json({ error: "DJ not found" }, { status: 404 });
    const role = user ? accountRole(user) ?? "dj" : null;
    return NextResponse.json({ hasLogin: !!user, staff: isStaffRole(role), eligible: role === "dj", on: hasWorkAccess(user) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/**
 * Turns Work access on or off for a DJ's login. Only owners and admins can
 * do this (it opens every client's details). Never applies to staff, client
 * or venue logins.
 */
export async function POST(req: NextRequest, { params }: P) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const supabase = await createClient();
  const {
    data: { user: me }
  } = await supabase.auth.getUser();
  if (!me || !isSecurityAdminRole(accountRole(me))) {
    return NextResponse.json({ error: "Only an owner or admin can change Work access." }, { status: 403 });
  }
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { on?: unknown };
  if (typeof body.on !== "boolean") return NextResponse.json({ error: "Say on or off." }, { status: 400 });
  try {
    const { dj, user } = await djLogin(id);
    if (!dj) return NextResponse.json({ error: "DJ not found" }, { status: 404 });
    if (!user) return NextResponse.json({ error: `${dj.display_name} needs a login first (Send setup link).` }, { status: 409 });
    const role = accountRole(user) ?? "dj";
    if (role !== "dj") return NextResponse.json({ error: isStaffRole(role) ? "This login is already staff." : "Work access is only for DJ logins." }, { status: 409 });

    // Stored as an explicit true/false: Supabase merges app_metadata, so a removed key would linger.
    const meta = { ...(user.app_metadata ?? {}), [WORK_ACCESS_FLAG]: body.on };
    const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: meta });
    if (error) throw error;
    await logActivity({ actorUserId: me.id, action: body.on ? "dj.work_access_on" : "dj.work_access_off", entityType: "dj", entityId: id, metadata: { dj: dj.display_name } });
    return NextResponse.json({ on: body.on });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
