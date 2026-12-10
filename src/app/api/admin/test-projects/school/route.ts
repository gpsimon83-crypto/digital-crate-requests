import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { testColumnsReady } from "@/lib/test-projects";
import { errorMessage } from "@/lib/error-message";

/**
 * Sets up (or finds) the fictional cast for a test school booking, all
 * flagged as test: Sample High School (a school with its portal on), its
 * advisor Avery Advisor, and Sample DJ. Addresses use example.com, which
 * can never receive email. Running it again reuses what's there.
 * The project itself is then requested from the school's portal (staff
 * preview), the way a real school does it.
 */
const SCHOOL = "Sample High School";
const ADVISOR = { first_name: "Avery", last_name: "Advisor", email: "avery.advisor@example.com", phone: "(262) 555-0142" };
const DJ = "Sample DJ (test)";

export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const db = createAdminClient();
  if (!(await testColumnsReady(db))) return NextResponse.json({ error: "Run migration 0078 in Supabase first." }, { status: 503 });
  try {
    let { data: venue } = await db.from("venues").select("id").eq("name", SCHOOL).eq("is_test", true).maybeSingle();
    if (!venue) {
      const r = await db
        .from("venues")
        .insert({ name: SCHOOL, location: "123 Example Ave, Sampletown, WI (fictional)", is_test: true, portal_enabled: true, venue_type: "school", venue_type_set: true, brand_colors: { primary: "#14213D", accent: "#F2B705" } })
        .select("id")
        .single();
      if (r.error) throw r.error;
      venue = r.data;
    }
    let { data: client } = await db.from("clients").select("id").eq("email", ADVISOR.email).maybeSingle();
    if (!client) {
      const r = await db.from("clients").insert({ ...ADVISOR, company_name: SCHOOL, is_test: true }).select("id").single();
      if (r.error) throw r.error;
      client = r.data;
    } else await db.from("clients").update({ is_test: true, company_name: SCHOOL }).eq("id", client.id);
    let { data: dj } = await db.from("djs").select("id").eq("display_name", DJ).eq("is_test", true).maybeSingle();
    if (!dj) {
      const r = await db.from("djs").insert({ display_name: DJ, is_test: true }).select("id").single();
      if (r.error) throw r.error;
      dj = r.data;
    }
    return NextResponse.json({ venueId: venue!.id, clientId: client!.id, djId: dj!.id, portal: `/admin/venues/${venue!.id}`, school: SCHOOL });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
