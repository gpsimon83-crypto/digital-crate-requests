import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { audit, requireVenueAccess } from "@/lib/venue/server";
import { venueKinds } from "@/lib/venue/school-server";
import { normalizeMusicRules } from "@/lib/venue/kinds";

/** School portal → Music rules: the school's staff set what students may request. */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const access = await requireVenueAccess(typeof body.venueId === "string" ? body.venueId : null);
  if (access instanceof NextResponse) return access;
  const { venue, user, preview } = access;
  if (preview) return NextResponse.json({ error: "This is a preview. Change a school's rules on its venue page in Admin." }, { status: 403 });
  try {
    const db = createAdminClient();
    const { kinds } = await venueKinds(db, [venue.id]);
    if (kinds.get(venue.id)?.venue_type !== "school") return NextResponse.json({ error: "Only schools have music rules." }, { status: 400 });
    const rules = normalizeMusicRules(body.musicRules);
    const { error } = await db.from("venues").update({ music_rules: rules }).eq("id", venue.id);
    if (error) throw error;
    await audit(venue.id, user, "school.music_rules", { cleanOnly: rules.cleanOnly, blockedArtists: rules.blockedArtists.length, blockedSongs: rules.blockedSongs.length });
    return NextResponse.json({ ok: true, musicRules: rules });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
