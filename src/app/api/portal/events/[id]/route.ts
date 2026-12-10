import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPortalClient, updateClientEventNight } from "@/lib/data/portal";
import { requirePortalReadAccess } from "@/lib/require-portal-access";
import { listEventPayments, computeBalance } from "@/lib/data/payments";
import { listContractsForEvent } from "@/lib/data/contracts";
import { listChangeOrdersForEvent } from "@/lib/data/contract-change-orders";
import { listUpcomingMeetingsForClient } from "@/lib/data/event-meetings";
import { schoolBlock } from "@/lib/school/server";
import { venueKinds } from "@/lib/venue/school-server";
import { recordPortalOpen } from "@/lib/portal-opens";
import { normalizeSchoolMusic, normalizeSongList } from "@/lib/school/events";
import { isSchoolEvent } from "@/lib/venue/school-server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requirePortalReadAccess(id);
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const event = access.event;
    // Track the client's visits (not staff previews).
    if (!access.isStaffPreview && access.viewer) await recordPortalOpen(createAdminClient(), id, access.viewer);

    // Payments is a separate concern from the rest of this page (contract,
    // night-builder) — a failure here (e.g. the payments migration not
    // applied yet) shouldn't take down the whole event page.
    let payments: Awaited<ReturnType<typeof listEventPayments>> = [];
    let balance = computeBalance(event, []);
    try {
      payments = await listEventPayments(id);
      balance = computeBalance(event, payments);
      // Clients see their own payments, not staff notes or voided entries.
      payments = payments
        .filter((p) => p.status !== "voided")
        .map((p) => ({ ...p, note: null, recorded_by: null, void_reason: null, voided_by: null }));
    } catch {
      // leave payments/balance at their zeroed defaults
    }

    const contracts = await listContractsForEvent(id);
    const contract = contracts.find((c) => c.status !== "void") ?? null;
    const changeOrders = await listChangeOrdersForEvent(id).catch(() => []);
    // Optional — a missing event_meetings table shouldn't take the page down.
    const meetings = await listUpcomingMeetingsForClient(id).catch(() => []);

    // Palette staff assigned to this event's category (optional: before migration 0057 the defaults apply).
    let portalThemeByCategory: Record<string, string> = {};
    try {
      const { data } = await createAdminClient().from("platform_settings").select("portal_theme_by_category").eq("id", true).maybeSingle();
      portalThemeByCategory = (data?.portal_theme_by_category as Record<string, string> | null) ?? {};
    } catch {
      // keep the built-in defaults
    }

    // School events (High School Events Portal): packages, progress, music, live requests.
    const school = await schoolBlock(createAdminClient(), event, { canSignPay: access.canSignPay, viaSchool: access.viaSchool, staffPreview: access.isStaffPreview }).catch(() => null);

    // The linked venue's photo for the Venue card (schools fall back to a school entrance on the page).
    let venueMedia: { coverUrl: string | null; isSchool: boolean } | null = null;
    const venueId = (event as { venue_id?: string | null }).venue_id;
    if (venueId) {
      try {
        const db = createAdminClient();
        const { data: v } = await db.from("venues").select("cover_url").eq("id", venueId).maybeSingle();
        const kind = (await venueKinds(db, [venueId])).kinds.get(venueId);
        venueMedia = { coverUrl: (v?.cover_url as string | null) ?? null, isSchool: kind?.venue_type === "school" };
      } catch {
        venueMedia = null;
      }
    }
    return NextResponse.json({ event, payments, balance, contract, changeOrders, meetings, staffPreview: access.isStaffPreview, portalThemeByCategory, school, venueMedia });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();
  const { mustPlay, doNotPlay, specialRequests, weddingMusicPlan, vendorContacts, dayTimeline, weatherBackupPlan, vendorMealCount, venueLoadInNotes } = body;
  const { schoolMusic } = body as { schoolMusic?: unknown };

  try {
    const client = await getPortalClient(user.id, id);
    if (!client) return NextResponse.json({ error: "No client record linked to this account" }, { status: 403 });

    const event = await updateClientEventNight(client.id, id, {
      ...(mustPlay !== undefined ? { must_play: normalizeSongList(mustPlay) } : {}),
      ...(doNotPlay !== undefined ? { do_not_play: normalizeSongList(doNotPlay) } : {}),
      ...(specialRequests !== undefined ? { special_requests: specialRequests } : {}),
      ...(weddingMusicPlan !== undefined ? { wedding_music_plan: weddingMusicPlan } : {}),
      ...(vendorContacts !== undefined ? { vendor_contacts: vendorContacts } : {}),
      ...(dayTimeline !== undefined ? { day_timeline: dayTimeline } : {}),
      ...(weatherBackupPlan !== undefined ? { weather_backup_plan: weatherBackupPlan } : {}),
      ...(vendorMealCount !== undefined ? { vendor_meal_count: vendorMealCount } : {}),
      ...(venueLoadInNotes !== undefined ? { venue_load_in_notes: venueLoadInNotes } : {})
    });
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    // School events: clean-edit preference and announcements & music cues (migration 0074).
    let savedSchoolMusic;
    if (schoolMusic !== undefined) {
      const db = createAdminClient();
      if (!(await isSchoolEvent(db, event))) return NextResponse.json({ error: "Only school events have this." }, { status: 400 });
      savedSchoolMusic = normalizeSchoolMusic(schoolMusic);
      const { error } = await db.from("events").update({ school_music: savedSchoolMusic }).eq("id", id);
      if (error) return NextResponse.json({ error: "School music planning needs a one-time database update (migration 0074). Your songs and timeline were saved." }, { status: 503 });
    }

    return NextResponse.json({ event, ...(savedSchoolMusic ? { schoolMusic: savedSchoolMusic } : {}) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
