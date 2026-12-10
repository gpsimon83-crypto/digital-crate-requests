import { NextRequest, NextResponse } from "next/server";
import { requireStaffOrDj } from "@/lib/require-staff-or-dj";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeEmailStyle } from "@/lib/email-style";
import { clearEmailStyleCache, getEmailStyle } from "@/lib/email-style-server";

/** The email look, for previews (staff and DJs). */
export async function GET() {
  const denied = await requireStaffOrDj();
  if (denied) return denied;
  return NextResponse.json({ style: await getEmailStyle() });
}

/** Save the email look (admins). */
export async function PUT(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const style = normalizeEmailStyle(await req.json().catch(() => null));
  const { error } = await createAdminClient().from("platform_settings").update({ email_style: style }).eq("id", true);
  if (error) return NextResponse.json({ error: /email_style/.test(error.message) ? "Run migration 0079 in Supabase first, then try again." : error.message }, { status: 503 });
  clearEmailStyleCache();
  return NextResponse.json({ style });
}
