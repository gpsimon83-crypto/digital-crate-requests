import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { isStaffRole, accountRole } from "@/lib/roles";
import { hasWorkAccess } from "@/lib/work-access";

/** Who is acting: staff, or a DJ with Work access (no money, no deleting). */
export type WorkActor = { user: User; staff: boolean };

/**
 * Gate for the admin Work tabs' API routes (projects, leads, contacts, venue
 * portals): staff, or a DJ login with Work access (see lib/work-access).
 * Both need a session that passed two-factor when it's set up or required.
 * Routes that touch money or delete records keep using requireAdmin.
 */
export async function requireWorkOrStaff(): Promise<WorkActor | NextResponse> {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const staff = isStaffRole(accountRole(user));
  if (!staff && !hasWorkAccess(user)) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  if (!(await staffSessionMeetsMfa(supabase))) {
    return NextResponse.json({ error: "Two-factor verification required", mfa: true }, { status: 403 });
  }
  return { user, staff };
}

/** For routes written against requireStaffUser's shape ({ userId, email }). */
export async function requireWorkUser(): Promise<{ userId: string; email: string | null; staff: boolean } | NextResponse> {
  const actor = await requireWorkOrStaff();
  if (actor instanceof NextResponse) return actor;
  return { userId: actor.user.id, email: actor.user.email ?? null, staff: actor.staff };
}

/** Same as requireAdmin's null-or-response shape, for routes that only need a yes/no. */
export async function requireWork(): Promise<NextResponse | null> {
  const actor = await requireWorkOrStaff();
  return actor instanceof NextResponse ? actor : null;
}
