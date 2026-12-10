import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { accountRole, isStaffRole } from "@/lib/roles";
import { hasWorkAccess } from "@/lib/work-access";

/**
 * For things only the business side uses (the Library's email templates,
 * contracts, brochures): staff, DJs with Work access, and DJ logins (a login
 * linked to a DJ profile). Clients and venue/school logins are refused.
 */
export async function requireStaffOrDj(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const role = accountRole(user);
  if (isStaffRole(role) || hasWorkAccess(user)) return null;
  if (role === "venue") return NextResponse.json({ error: "Not available" }, { status: 403 });
  try {
    const { data: dj } = await createAdminClient().from("djs").select("id").eq("auth_user_id", user.id).maybeSingle();
    if (dj) return null;
  } catch {
    // fall through: refuse
  }
  return NextResponse.json({ error: "Not available" }, { status: 403 });
}
