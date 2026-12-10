import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { getEventByCode } from "@/lib/data/requests";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { accountRole, isStaffRole } from "@/lib/roles";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { djRowForUser, viewAsDjIdFor } from "@/lib/view-as";
import { liveRequestsEligible } from "@/lib/school/events";
import { venueKinds } from "@/lib/venue/school-server";

/** What a guest page may see. Event codes are short and printed on QR signs, so they're not secrets. */
const PUBLIC_EVENT = "id, event_code, title, status, starts_at, ends_at, event_type, hero_image_url, guest_request_settings, dj_id, venue_id, djs(id, display_name, photo_url, hero_settings), venues(id, name)";

/**
 * Event lookup by code. Guests (the public request pages) get only the
 * public fields above. Staff and the event's assigned DJ get the full
 * record their dashboards use. Client details, pricing, notes and DJ
 * contact info are never returned to the public.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9-]{3,40}$/.test(code)) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  try {
    const supabase = await createClient();
    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (user) {
      const viewing = await viewAsDjIdFor(createAdminClient(), user.id);
      const isStaff = !viewing && isStaffRole(accountRole(user)) && (await staffSessionMeetsMfa(supabase));
      const event = await getEventByCode(code);
      if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
      // Staff and the DJ see a school's full music rules.
      const rules = await schoolRulesFor(event.venue_id as string | null);
      if (isStaff) return NextResponse.json({ event: { ...event, schoolRules: rules } });
      const dj = await djRowForUser(createAdminClient(), user.id);
      if (dj && event.dj_id === dj.id) return NextResponse.json({ event: { ...event, schoolRules: rules } });
    }

    const db = createAdminClient();
    const { data, error } = await db.from("events").select(PUBLIC_EVENT).eq("event_code", code).maybeSingle();
    if (error || !data) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    // A school dance shows its music rules on the request page (not the blocked lists themselves).
    const full = await schoolRulesFor(data.venue_id as string | null);
    const schoolRules = full ? { cleanOnly: full.cleanOnly, note: full.note, hasBlocked: full.blockedArtists.length + full.blockedSongs.length > 0 } : null;
    // A school dance takes requests only with a confirmed package that includes them.
    let requestsClosed = false;
    if (full) {
      const ent = await db.from("events").select("entitlements").eq("id", (data as { id: string }).id).maybeSingle();
      requestsClosed = !ent.error && !liveRequestsEligible({ status: (data as { status: string | null }).status, entitlements: ent.data?.entitlements });
    }
    return NextResponse.json({ event: { ...data, schoolRules, requestsClosed } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

async function schoolRulesFor(venueId: string | null) {
  if (!venueId) return null;
  const kind = (await venueKinds(createAdminClient(), [venueId])).kinds.get(venueId);
  return kind?.venue_type === "school" ? kind.music_rules : null;
}
