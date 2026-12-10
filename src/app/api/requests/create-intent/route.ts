import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { createSongRequest } from "@/lib/data/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { venueKinds } from "@/lib/venue/school-server";
import { musicRuleProblem } from "@/lib/venue/kinds";

/**
 * Paid requests authorize only — capture happens in /mark-played once the
 * DJ actually plays the song. Free requests skip Stripe entirely.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { eventId, songTitle, artist, amountCents = 0, customerId } = body;

  if (!eventId || !songTitle) {
    return NextResponse.json({ error: "eventId and songTitle are required" }, { status: 400 });
  }

  // A school's music rules (School portal) decide what students can request, before any payment.
  const blocked = await schoolRuleProblem(String(eventId), { title: String(songTitle), artist: artist ? String(artist) : null, explicit: body.explicit === true });
  if (blocked) return NextResponse.json({ error: blocked, blockedByRules: true }, { status: 422 });

  if (amountCents <= 0) {
    const request = await createSongRequest({ eventId, songTitle, artist, customerId, isPaid: false });
    return NextResponse.json({ request });
  }

  const intent = await getStripe().paymentIntents.create({
    amount: amountCents,
    currency: "usd",
    capture_method: "manual",
    metadata: { type: "request", eventId, songTitle, artist: artist ?? "" },
  });

  const request = await createSongRequest({
    eventId,
    songTitle,
    artist,
    customerId,
    isPaid: true,
    amountCents,
    paymentIntentId: intent.id,
  });

  return NextResponse.json({ request, clientSecret: intent.client_secret });
}

async function schoolRuleProblem(eventId: string, song: { title: string; artist: string | null; explicit: boolean }): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("venue_id").eq("id", eventId).maybeSingle();
    if (!ev?.venue_id) return null;
    const kind = (await venueKinds(db, [ev.venue_id])).kinds.get(ev.venue_id);
    return kind?.venue_type === "school" ? musicRuleProblem(kind.music_rules, song) : null;
  } catch {
    return null;
  }
}
