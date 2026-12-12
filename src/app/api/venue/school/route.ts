import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { requireVenueAccess } from "@/lib/venue/server";
import { venueKinds } from "@/lib/venue/school-server";
import { computeBalance, type PaymentRow } from "@/lib/data/payments";
import { liveRequestsEligible, nextAction } from "@/lib/school/events";

/**
 * The School portal (a venue whose type is School): the school's dances
 * with their DJ, contract and balance, the student request link for each,
 * the school's music rules and colors, and the dates it has asked for.
 * Anything else about a venue (kind: "bar" etc.) answers { school: false },
 * and the bar portal is shown instead.
 */
export async function GET(req: NextRequest) {
  const access = await requireVenueAccess(req.nextUrl.searchParams.get("venue"));
  if (access instanceof NextResponse) return access;
  const { venue, venues, preview } = access;
  try {
    const db = createAdminClient();
    const { ready, kinds } = await venueKinds(db, [venue.id]);
    const kind = kinds.get(venue.id);
    if (!ready || kind?.venue_type !== "school") return NextResponse.json({ school: false });

    const { data: rows, error } = await db
      .from("events")
      .select("id, title, event_code, event_type, starts_at, ends_at, status, contract_status, quoted_amount, final_amount, expected_guests, guest_request_settings, package_id, package_snapshot, djs(display_name, photo_url, bio, hero_settings)")
      .eq("venue_id", venue.id)
      .neq("status", "declined")
      .order("starts_at", { ascending: true });
    if (error) throw error;
    const ids = (rows ?? []).map((r) => r.id as string);
    const { data: pays } = ids.length ? await db.from("payments").select("event_id, amount_cents, status").in("event_id", ids).eq("status", "succeeded") : { data: [] };
    // Live requests per dance (events.entitlements, migration 0074). Before the migration every dance keeps its link.
    const ent = ids.length ? await db.from("events").select("id, entitlements").in("id", ids) : { data: [], error: null };
    const entById = new Map(((ent.error ? [] : ent.data) ?? []).map((e) => [e.id as string, e.entitlements]));
    const now = Date.now();
    const dances = (rows ?? []).map((r) => {
      const mine = ((pays ?? []) as (PaymentRow & { event_id: string })[]).filter((p) => p.event_id === r.id);
      const bal = computeBalance(r as { quoted_amount: number | null; final_amount: number | null }, mine);
      const dj = Array.isArray(r.djs) ? r.djs[0] : r.djs;
      return {
        id: r.id,
        title: r.title,
        eventCode: r.event_code,
        eventType: r.event_type,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        status: r.status,
        contractStatus: r.contract_status ?? "none",
        guests: r.expected_guests,
        totalCents: bal.totalDueCents,
        paidCents: bal.paidCents,
        balanceCents: bal.balanceCents,
        dj: dj ? { name: dj.display_name, photoUrl: dj.photo_url, bio: dj.bio ?? null } : null,
        packageName: ((r.package_snapshot as { name?: string } | null)?.name as string | undefined) ?? null,
        liveRequests: ent.error ? true : liveRequestsEligible({ status: r.status, entitlements: entById.get(r.id) }),
        nextAction: nextAction({ status: r.status, package_id: r.package_id, package_snapshot: r.package_snapshot, contract_status: r.contract_status, balanceCents: bal.balanceCents, startsAt: r.starts_at, quoted: r.quoted_amount != null || r.final_amount != null }),
        upcoming: !r.starts_at || new Date(r.ends_at ?? r.starts_at).getTime() >= now - 6 * 3600_000
      };
    });

    // A test school (migration 0078); before it, no school is a test.
    const t = await db.from("venues").select("is_test").eq("id", venue.id).maybeSingle();
    const isTest = !t.error && !!(t.data as { is_test?: boolean } | null)?.is_test;
    return NextResponse.json({
      school: true,
      today: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()),
      preview,
      venues,
      venue: {
        id: venue.id,
        name: venue.name,
        isTest,
        logoUrl: venue.logo_url,
        coverUrl: venue.cover_url,
        coverFocus: venue.cover_focus,
        city: [venue.city, venue.state].filter(Boolean).join(", ") || venue.location,
        contact: { name: venue.dcdjs_contact_name, email: venue.dcdjs_contact_email, phone: venue.dcdjs_contact_phone },
        colors: kind.brand_colors,
        musicRules: kind.music_rules
      },
      upcoming: dances.filter((d) => d.upcoming),
      past: dances.filter((d) => !d.upcoming).reverse()
    });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
