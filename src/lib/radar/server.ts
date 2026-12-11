/** Server-only helpers for DJ Drive Radar: who's asking, and their own Crate Request counts. */

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { djRowForUser } from "@/lib/view-as";
import { accountRole, isStaffRole } from "@/lib/roles";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { songKey } from "./match";
import { memoryMode } from "./store";
import type { RequestRecord } from "./state";

export interface RadarActor {
  /** The DJ whose Radar is open (null: staff with no DJ picked yet). */
  djId: string | null;
  name: string | null;
  /** Owner/admin/manager: may open any DJ's Radar and change the office settings. */
  isStaff: boolean;
  /** Staff only: every DJ, for the picker. */
  djs?: { id: string; name: string }[];
  /** Staff's own linked DJ profile, if any. */
  ownDjId?: string | null;
  /** Who is signed in (for "last changed by"), not the DJ whose Radar is open. */
  signedInAs: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Who's using Drive Radar. A DJ always gets their own. Staff get the DJ they
 * picked (any DJ), else their own linked DJ profile; they can also change the
 * office settings. Local memory runs: staff with a test DJ.
 */
export async function radarActor(requestedDjId?: string | null): Promise<RadarActor | { error: string; status: number }> {
  if (memoryMode()) {
    // Local runs only: radar_dev_user=admin|dj-a|dj-b picks who is "signed in", to test an admin and two DJs.
    const djs = [{ id: "dev-test-dj", name: "Test DJ A (local run)" }, { id: "dev-test-dj-2", name: "Test DJ B (local run)" }];
    const who = (await cookies()).get("radar_dev_user")?.value ?? "admin";
    if (who === "dj-a") return { djId: djs[0].id, name: djs[0].name, isStaff: false, signedInAs: djs[0].name };
    if (who === "dj-b") return { djId: djs[1].id, name: djs[1].name, isStaff: false, signedInAs: djs[1].name };
    const pick = djs.find((d) => d.id === requestedDjId) ?? djs[0];
    return { djId: pick.id, name: pick.name, isStaff: true, djs, ownDjId: djs[0].id, signedInAs: "Local admin" };
  }
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 };
  const db = createAdminClient();
  if (isStaffRole(accountRole(user))) {
    if (!(await staffSessionMeetsMfa(supabase))) return { error: "Two-factor verification required", status: 403 };
    const { data: all } = await db.from("djs").select("id, display_name").order("display_name").limit(500);
    const djs = ((all ?? []) as { id: string; display_name: string | null }[]).map((d) => ({ id: d.id, name: d.display_name ?? "DJ" }));
    const { data: own } = await db.from("djs").select("id").eq("auth_user_id", user.id).maybeSingle();
    const ownDjId = (own as { id: string } | null)?.id ?? null;
    const wanted = requestedDjId && UUID.test(requestedDjId) && djs.some((d) => d.id === requestedDjId) ? requestedDjId : ownDjId;
    const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
    const signedInAs = meta.full_name || meta.name || user.email || "Admin";
    return { djId: wanted, name: djs.find((d) => d.id === wanted)?.name ?? null, isStaff: true, djs, ownDjId, signedInAs };
  }
  const dj = await djRowForUser<{ id: string; display_name: string }>(db, user.id, "id, display_name");
  if (!dj) return { error: "Your login isn't linked to a DJ profile yet. Ask the office to link it.", status: 403 };
  return { djId: dj.id, name: dj.display_name, isStaff: false, signedInAs: dj.display_name };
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
