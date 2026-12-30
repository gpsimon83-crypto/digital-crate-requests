import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner } from "@/lib/schedule/guard";
import { normalizeLocations } from "@/lib/venue/locations";
import { STRENGTH_TAGS } from "@/lib/schedule/tags";


/** Office placement notes: DJ strengths and readiness, venue requirements/preferences, and the kind of night each location runs. */
export async function GET() {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const db = createAdminClient();
  const [place, demand, tags, venues, djs] = await Promise.all([
    db.from("dj_placement").select("dj_id, strengths, readiness, note"),
    db.from("venue_dj_demand").select("id, venue_id, location_id, dj_id, kind, weekdays, note"),
    db.from("venue_shift_tags").select("id, venue_id, location_id, weekday, tag"),
    db.from("venues").select("id, name, locations").eq("is_active", true).order("name"),
    db.from("djs").select("id, display_name, is_test").order("display_name")
  ]);
  for (const r of [place, demand, tags, venues, djs]) if (r.error) return NextResponse.json({ error: r.error.message }, { status: 503 });
  return NextResponse.json({
    tagsList: STRENGTH_TAGS,
    placement: place.data ?? [],
    demand: demand.data ?? [],
    shiftTags: tags.data ?? [],
    venues: ((venues.data ?? []) as { id: string; name: string; locations: unknown }[]).map((v) => ({ id: v.id, name: v.name, locations: normalizeLocations(v.locations).map((l) => ({ id: l.id, name: l.name })) })),
    djs: ((djs.data ?? []) as { id: string; display_name: string; is_test: boolean | null }[]).filter((d) => !d.is_test).map((d) => ({ id: d.id, name: d.display_name }))
  });
}

const tagOk = (t: unknown) => typeof t === "string" && /^[a-z0-9_]{2,40}$/.test(t);

export async function POST(req: NextRequest) {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const db = createAdminClient();
  const now = new Date().toISOString();
  let res: { error: { message: string } | null } = { error: null };
  switch (b.kind) {
    case "placement": {
      const strengths = Array.isArray(b.strengths) ? (b.strengths as unknown[]).filter(tagOk).slice(0, 12) : [];
      const readiness = ["solo_regular", "busier_room", "paired"].includes(String(b.readiness)) ? String(b.readiness) : null;
      res = await db.from("dj_placement").upsert({ dj_id: String(b.djId), strengths, readiness, note: typeof b.note === "string" ? b.note.slice(0, 500) : null, updated_by: who.userId, updated_at: now }, { onConflict: "dj_id" });
      break;
    }
    case "demand_add": {
      if (!["required", "preferred"].includes(String(b.demand))) return NextResponse.json({ error: "Requirement or preference?" }, { status: 400 });
      const weekdays = Array.isArray(b.weekdays) && b.weekdays.length ? (b.weekdays as unknown[]).map(Number).filter((d) => d >= 0 && d <= 6) : null;
      res = await db.from("venue_dj_demand").insert({ venue_id: String(b.venueId), location_id: String(b.locationId ?? ""), dj_id: String(b.djId), kind: String(b.demand), weekdays, note: typeof b.note === "string" ? b.note.slice(0, 300) : null, created_by: who.userId });
      break;
    }
    case "demand_remove":
      res = await db.from("venue_dj_demand").delete().eq("id", String(b.id));
      break;
    case "tag_add": {
      if (!tagOk(b.tag)) return NextResponse.json({ error: "Tags use lowercase letters and underscores." }, { status: 400 });
      const wd = b.weekday === null || b.weekday === undefined || b.weekday === "" ? null : Number(b.weekday);
      res = await db.from("venue_shift_tags").insert({ venue_id: String(b.venueId), location_id: String(b.locationId ?? ""), weekday: wd, tag: String(b.tag) });
      break;
    }
    case "tag_remove":
      res = await db.from("venue_shift_tags").delete().eq("id", String(b.id));
      break;
    default:
      return NextResponse.json({ error: "Unknown change" }, { status: 400 });
  }
  return res.error ? NextResponse.json({ error: res.error.message }, { status: 503 }) : NextResponse.json({ ok: true });
}
