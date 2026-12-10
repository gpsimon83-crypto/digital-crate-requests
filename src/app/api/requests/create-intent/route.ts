import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { createSongRequest } from "@/lib/data/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { venueKinds } from "@/lib/venue/school-server";
import { musicRuleProblem } from "@/lib/venue/kinds";
import { liveRequestsEligible } from "@/lib/school/events";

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

  // Paused by the DJ, a school dance without live requests, or a song the school's rules don't allow: refused before any payment.
  const gate = await requestGate(String(eventId), { title: String(songTitle), artist: artist ? String(artist) : null, explicit: body.explicit === true });
  if (gate) return NextResponse.json({ error: gate.error, ...(gate.status === 422 ? { blockedByRules: true } : { requestsClosed: true }) }, { status: gate.status });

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

async function requestGate(eventId: string, song: { title: string; artist: string | null; explicit: boolean }): Promise<{ error: string; status: number } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("venue_id, status, guest_request_settings").eq("id", eventId).maybeSingle();
    if (!ev) return null;
    if ((ev.guest_request_settings as { requestsPaused?: boolean } | null)?.requestsPaused) {
      return { error: "Requests are paused right now. Try again in a bit.", status: 423 };
    }
    if (!ev.venue_id) return null;
    const kind = (await venueKinds(db, [ev.venue_id])).kinds.get(ev.venue_id);
    if (kind?.venue_type !== "school") return null;
    // Live QR requests come with confirmed School Plus / Signature (events.entitlements, migration 0074).
    const ent = await db.from("events").select("entitlements").eq("id", eventId).maybeSingle();
    if (!ent.error && !liveRequestsEligible({ status: ev.status, entitlements: ent.data?.entitlements })) {
      return { error: "Song requests aren't open for this dance.", status: 403 };
    }
    const problem = musicRuleProblem(kind.music_rules, song);
    return problem ? { error: problem, status: 422 } : null;
  } catch {
    return null;
  }
}
