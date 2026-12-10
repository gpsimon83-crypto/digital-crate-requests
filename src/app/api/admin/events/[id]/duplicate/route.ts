import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaffUser } from "@/lib/comm/server";
import { errorMessage } from "@/lib/error-message";
import { createEvent } from "@/lib/data/events";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { normalizeSchoolMusic } from "@/lib/school/events";
import { logActivity } from "@/lib/activity";

type Params = { params: Promise<{ id: string }> };

/**
 * "Duplicate for next year" (school dances): a new draft with the same school,
 * client, venue, load-in notes, music rules and timeline structure (times
 * cleared). Package, price, DJ, contracts, payments, messages, requests and
 * day-of contacts stay with the original. The office must confirm the new date
 * and that contacts, package and price will be confirmed again.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const staff = await requireStaffUser();
  if (staff instanceof NextResponse) return staff;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { startsAt?: unknown; endsAt?: unknown; title?: unknown; confirmed?: unknown };
  const startsAt = typeof b.startsAt === "string" && !Number.isNaN(Date.parse(b.startsAt)) ? new Date(b.startsAt).toISOString() : null;
  const endsAt = typeof b.endsAt === "string" && !Number.isNaN(Date.parse(b.endsAt)) ? new Date(b.endsAt).toISOString() : null;
  if (!startsAt) return NextResponse.json({ error: "Pick the new date." }, { status: 400 });
  if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return NextResponse.json({ error: "The end time must be after the start." }, { status: 400 });
  if (b.confirmed !== true) return NextResponse.json({ error: "Confirm the contacts, package and price checks first." }, { status: 400 });

  try {
    const db = createAdminClient();
    const { data: src } = await db
      .from("events")
      .select("id, title, event_type, event_category, venue_id, client_id, expected_guests, venue_load_in_notes, day_timeline, do_not_play, timezone, starts_at")
      .eq("id", id)
      .maybeSingle();
    if (!src) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!(await isSchoolEvent(db, src))) return NextResponse.json({ error: "Only school dances can be duplicated for next year." }, { status: 400 });
    if (src.starts_at && Date.parse(startsAt) <= Date.parse(src.starts_at)) return NextResponse.json({ error: "The new date must be after the original dance." }, { status: 400 });

    const title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 200) : String(src.title);
    const created = await createEvent({
      title,
      venueId: src.venue_id ?? undefined,
      clientId: src.client_id ?? undefined,
      startsAt,
      endsAt: endsAt ?? undefined,
      status: "inquiry",
      eventType: src.event_type ?? undefined,
      expectedGuests: src.expected_guests ?? undefined
    });
    const timeline = ((src.day_timeline ?? []) as { label?: string; note?: string }[]).filter((t) => t.label?.trim()).map((t) => ({ time: "", label: t.label!.trim(), ...(t.note ? { note: t.note } : {}) }));
    const base = {
      event_category: src.event_category,
      timezone: src.timezone,
      venue_load_in_notes: src.venue_load_in_notes,
      day_timeline: timeline,
      do_not_play: src.do_not_play ?? [],
      internal_notes: `Duplicated from "${src.title}" for next year. Confirm the date, the school's contacts, the package and the price before booking.`
    };
    const { error: e1 } = await db.from("events").update(base).eq("id", created.id);
    if (e1) throw e1;
    // Music rules (clean edits, cue structure) need migration 0074; the draft is fine without them.
    const sm = await db.from("events").select("school_music").eq("id", id).maybeSingle();
    if (!sm.error && sm.data?.school_music) {
      const m = normalizeSchoolMusic(sm.data.school_music);
      await db.from("events").update({ school_music: { ...m, cues: m.cues.map((c) => ({ ...c, time: "" })) } }).eq("id", created.id);
    }
    await logActivity({ actorUserId: staff.userId, actorLabel: staff.email, action: "event.duplicated_next_year", entityType: "event", entityId: created.id, eventId: created.id, metadata: { from: id } });
    await logActivity({ actorUserId: staff.userId, actorLabel: staff.email, action: "event.duplicated_next_year", entityType: "event", entityId: id, eventId: id, metadata: { to: created.id } });
    return NextResponse.json({ id: created.id });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
