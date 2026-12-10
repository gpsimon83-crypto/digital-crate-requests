import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { requireVenueAdmin } from "@/lib/venue/server";

/** Venue directory for Admin → Venues: portal status and manager counts. */
export async function GET() {
  const admin = await requireVenueAdmin();
  if (admin instanceof NextResponse) return admin;
  try {
    const db = createAdminClient();
    const [{ data: venues, error }, { data: managers, error: mErr }] = await Promise.all([
      db.from("venues").select("id, name, location, city, state, is_active, portal_enabled, logo_url, cover_url").order("name"),
      db.from("venue_managers").select("venue_id, is_active")
    ]);
    if (error) throw error;
    // Before the venue portal migration runs, venue_managers won't exist yet.
    const counts = new Map<string, number>();
    if (!mErr) for (const m of managers ?? []) if (m.is_active) counts.set(m.venue_id, (counts.get(m.venue_id) ?? 0) + 1);
    // Each venue's type (migration 0073), when the column is there.
    const { data: types, error: tErr } = await db.from("venues").select("id, venue_type");
    const typeOf = new Map(((types ?? []) as { id: string; venue_type: string }[]).map((t) => [t.id, t.venue_type]));
    return NextResponse.json({
      migrated: !mErr,
      typesReady: !tErr,
      venues: (venues ?? []).map((v) => ({ ...v, managers: counts.get(v.id) ?? 0, venue_type: typeOf.get(v.id) ?? null }))
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
