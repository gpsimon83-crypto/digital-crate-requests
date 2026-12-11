/** Server-only helpers for DJ Drive Radar: who's asking, and their own Crate Request counts. */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { djRowForUser } from "@/lib/view-as";
import { songKey } from "./match";
import { memoryMode } from "./store";
import type { RequestRecord } from "./state";

/** The DJ this login acts as (their own profile, or the DJ staff are viewing as). Local memory runs use a test DJ. */
export async function radarDj(): Promise<{ id: string; name: string } | { error: string; status: number }> {
  if (memoryMode()) return { id: "dev-test-dj", name: "Test DJ (local run)" };
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 };
  const dj = await djRowForUser<{ id: string; display_name: string }>(createAdminClient(), user.id, "id, display_name");
  if (!dj) return { error: "Your login isn't linked to a DJ profile yet. Ask the office to link it.", status: 403 };
  return { id: dj.id, name: dj.display_name };
}

/**
 * Requests at this DJ's own events in the last 60 days, from Crate Request,
 * counted per song per event. Only song, artist, date and count are read:
 * no guest names, phone numbers or emails. Test projects are left out.
 */
export async function crateRequestsFor(djId: string, now = new Date()): Promise<RequestRecord[]> {
  if (memoryMode()) return [];
  const db = createAdminClient();
  const since = new Date(now.getTime() - 60 * 86_400_000).toISOString();
  const until = new Date(now.getTime() + 86_400_000).toISOString();
  const { data: events, error } = await db.from("events").select("id, starts_at, venue_id, is_test").eq("dj_id", djId).gte("starts_at", since).lte("starts_at", until).limit(500);
  let rows = events as { id: string; starts_at: string; venue_id: string | null; is_test?: boolean }[] | null;
  if (error) {
    // Before migration 0078 there's no is_test column.
    const again = await db.from("events").select("id, starts_at, venue_id").eq("dj_id", djId).gte("starts_at", since).lte("starts_at", until).limit(500);
    if (again.error) return [];
    rows = again.data as typeof rows;
  }
  const real = (rows ?? []).filter((e) => !e.is_test);
  if (!real.length) return [];
  const venueIds = [...new Set(real.map((e) => e.venue_id).filter(Boolean))] as string[];
  const school = new Set<string>();
  if (venueIds.length) {
    const { data: venues } = await db.from("venues").select("id, venue_type").in("id", venueIds);
    for (const v of (venues ?? []) as { id: string; venue_type?: string | null }[]) if (v.venue_type === "school") school.add(v.id);
  }
  const byEvent = new Map(real.map((e) => [e.id, e]));
  const { data: reqs } = await db.from("song_requests").select("event_id, song_title, artist").in("event_id", [...byEvent.keys()]).limit(20000);
  const counts = new Map<string, RequestRecord>();
  for (const r of (reqs ?? []) as { event_id: string; song_title: string; artist: string | null }[]) {
    const e = byEvent.get(r.event_id);
    if (!e || !r.song_title) continue;
    const k = `${r.event_id}::${songKey(r.artist ?? "", r.song_title)}`;
    const rec = counts.get(k) ?? { title: r.song_title, artist: r.artist ?? "", date: e.starts_at.slice(0, 10), count: 0, school: !!e.venue_id && school.has(e.venue_id), eventId: e.id, origin: "crate_request" as const };
    rec.count++;
    counts.set(k, rec);
  }
  return [...counts.values()];
}
