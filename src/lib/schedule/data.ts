/**
 * Monthly DJ Schedule: gathers the real inputs for one month and saves drafts.
 *
 * Sources (no invented data):
 * - Members-area Availability Hub: roster (WordPress account ids), each DJ's
 *   day answers (no private notes), "N/A" posts on the shared calendar, and
 *   every gig's state, via /schedule-month.
 * - Venue nights per venue location: fetchVenueNights (the same feed the
 *   venue portal uses), credited to a location with locationForMatched, so
 *   two branches of one venue on the same date stay two shifts.
 * - Venue requests: venue_night_plans.dj_request_id, always with location_id.
 * - CRM bookings (events with a DJ) and recurring-booking nights.
 * - Office notes: dj_placement, venue_dj_demand, venue_shift_tags.
 * Confirmations go back through the Hub (hubConfirm) or, for a CRM
 * recurring-booking night, the existing "assign" step.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchVenueNights, type CalendarNight } from "@/lib/venue/calendar-feed";
import { locationForMatched, locationForText, locationSearchNames, normalizeLocations, type VenueLocation } from "@/lib/venue/locations";
import { venueSearchNames, resolveDjName, fold, type CalendarDjName } from "@/lib/venue/calendar-options";
import { fetchHubMonth, type HubMonth } from "@/lib/schedule/hub";
import { addDays, draftMonth, localInstant, type BusyBlock, type DayAvailability, type DraftInput, type DraftItem, type DjInput, type ShiftInput } from "@/lib/schedule/engine";

export const SCHEDULE_TZ = "America/Chicago";
export const DEFAULT_BUFFER_MINUTES = Number(process.env.SCHEDULE_BUFFER_MINUTES ?? 60) || 0;

export interface ShiftMeta {
  key: string;
  venueName: string;
  locationName: string | null;
  feedState: string | null;
}

export interface MonthNeeds {
  /** Members-area accounts with no CRM DJ linked. */
  unlinkedAccounts: { wp_user_id: number; name: string; email: string; suggestedDjId: string | null }[];
  /** CRM DJs with no members-area account linked (can't be scheduled). */
  unlinkedDjs: { id: string; name: string }[];
  /** Calendar names matched to an account only loosely: check them. */
  looseMatches: { name: string; wp_user_id: number | null; where: string }[];
  /** Venues the feed couldn't read. */
  feedProblems: { venue: string; status: string }[];
  /** DJs with no placement notes yet (blank on purpose: for the office to fill in). */
  djsWithoutNotes: number;
  /** Members-area accounts linked automatically this run (same name or email, one match each way). */
  autoLinked?: { name: string; djName: string }[];
}

export interface MonthInput {
  input: DraftInput;
  meta: Map<string, ShiftMeta>;
  needs: MonthNeeds;
  hub: HubMonth;
  djNames: Map<string, string>;
}

const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return { first: `${month}-01`, last: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
};

/** "DJ J.Prime", "J Prime", "jprime" and "Omertà" / "Omerta" all compare equal. */
export function djKey(name: string | null | undefined): string {
  return fold(String(name ?? "")).replace(/^\s*dj\s+/i, "").replace(/[^a-z0-9]+/g, "");
}

function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The shared calendar often uses placeholder times (a 1-hour entry at 4 AM or
 * 8 AM for a night gig). Unless an entry looks like a real evening booking
 * (2+ hours, starting from noon on), treat it as that date's night: 5 PM to 3 AM.
 */
export function nightWindow(date: string, startsAt: string | null, endsAt: string | null, allDay: boolean, tz = SCHEDULE_TZ): { start: string; end: string } {
  if (!allDay && startsAt && endsAt) {
    const hours = (Date.parse(endsAt) - Date.parse(startsAt)) / 3600000;
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(startsAt)));
    if (hours >= 2 && hour >= 12) return { start: startsAt, end: endsAt };
  }
  return { start: localInstant(date, "17:00", tz), end: localInstant(addDays(date, 1), "03:00", tz) };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

/** Everything the draft needs for one month, read fresh. */
export async function loadMonth(db: SupabaseClient, month: string, emailsByAuthId?: Map<string, string>): Promise<MonthInput> {
  const { first, last } = monthRange(month);
  const hub = await fetchHubMonth(month);
  const gigById = new Map(hub.gigs.map((g) => [g.id, g]));

  const [djRes, linkRes, placeRes, venueRes, djNameRes, demandRes, tagRes, planRes, histRes, lockRes] = await Promise.all([
    db.from("djs").select("id, display_name, auth_user_id, is_test"),
    db.from("dj_hub_links").select("dj_id, wp_user_id"),
    db.from("dj_placement").select("dj_id, strengths, readiness"),
    db.from("venues").select("id, name, calendar_names, locations, is_active").eq("is_active", true),
    db.from("calendar_dj_names").select("id, calendar_name, display_name"),
    db.from("venue_dj_demand").select("venue_id, location_id, dj_id, kind, weekdays"),
    db.from("venue_shift_tags").select("venue_id, location_id, weekday, tag"),
    // Venue DJ requests for this month: location_id selected explicitly so branches stay separate.
    db.from("venue_night_plans").select("venue_id, location_id, night_date, dj_request_id").gte("night_date", first).lte("night_date", last).not("dj_request_id", "is", null),
    db.from("venue_night_plans").select("venue_id, location_id, dj_request_id").gte("night_date", addDays(first, -180)).lt("night_date", first).not("dj_request_id", "is", null),
    db.from("schedule_items").select("shift_key, dj_id, backup_dj_id, locked, status").eq("month", month)
  ]);
  for (const r of [djRes, linkRes, placeRes, venueRes, demandRes, tagRes, planRes, histRes, lockRes]) if (r.error) throw r.error;

  type DjRow = { id: string; display_name: string; auth_user_id: string | null; is_test: boolean | null };
  const djRows = ((djRes.data ?? []) as DjRow[]).filter((d) => !d.is_test);
  const links = new Map(((linkRes.data ?? []) as { dj_id: string; wp_user_id: number }[]).map((l) => [l.dj_id, Number(l.wp_user_id)]));
  // Link members-area accounts to CRM DJs when the name (or email) matches exactly one each way.
  const autoLinked: { name: string; djName: string }[] = [];
  {
    const linkedWpNow = new Set(links.values());
    const free = djRows.filter((d) => !links.has(d.id));
    const claimed = new Set<string>();
    const rows: { dj_id: string; wp_user_id: number; linked_at: string }[] = [];
    for (const r of hub.roster) {
      if (linkedWpNow.has(r.wp_user_id)) continue;
      const byName = free.filter((d) => djKey(d.display_name) && djKey(d.display_name) === djKey(r.name));
      const byEmail = emailsByAuthId && r.email ? free.filter((d) => d.auth_user_id && emailsByAuthId.get(d.auth_user_id) === r.email) : [];
      const pick = byName.length === 1 ? byName[0] : byEmail.length === 1 ? byEmail[0] : null;
      if (!pick || claimed.has(pick.id)) continue;
      const rivals = hub.roster.filter((x) => x.wp_user_id !== r.wp_user_id && djKey(x.name) === djKey(r.name));
      if (byName.length === 1 && rivals.length) continue;
      claimed.add(pick.id);
      rows.push({ dj_id: pick.id, wp_user_id: r.wp_user_id, linked_at: new Date().toISOString() });
      links.set(pick.id, r.wp_user_id);
      autoLinked.push({ name: r.name, djName: pick.display_name });
    }
    if (rows.length) {
      const { error } = await db.from("dj_hub_links").upsert(rows, { onConflict: "dj_id" });
      if (error) throw error;
    }
  }
  const djByWp = new Map([...links].map(([dj, wp]) => [wp, dj]));
  const place = new Map(((placeRes.data ?? []) as { dj_id: string; strengths: string[] | null; readiness: DjInput["readiness"] }[]).map((p) => [p.dj_id, p]));
  const djs: DjInput[] = djRows.map((d) => ({ id: d.id, name: d.display_name, wpUserId: links.get(d.id) ?? null, strengths: place.get(d.id)?.strengths ?? [], readiness: place.get(d.id)?.readiness ?? null }));
  const djNames = new Map(djs.map((d) => [d.id, d.name]));
  const djForWp = (wp: number | null | undefined) => (wp ? (djByWp.get(Number(wp)) ?? null) : null);

  // Availability (Hub answers) and N/A posts.
  const availability = new Map<number, Map<string, DayAvailability>>();
  for (const a of hub.availability) {
    const m = availability.get(a.wp_user_id) ?? new Map<string, DayAvailability>();
    m.set(a.day, { status: a.status, start: a.start, end: a.end });
    availability.set(a.wp_user_id, m);
  }
  const calendarOff = new Set(hub.calendar_off.filter((c) => c.wp_user_id).map((c) => `${c.wp_user_id}|${c.day}`));
  const looseMatches: MonthNeeds["looseMatches"] = hub.calendar_off.filter((c) => c.match === "loose").map((c) => ({ name: c.name, wp_user_id: c.wp_user_id, where: `N/A on ${c.day}` }));

  // Venue nights, per venue, credited to locations.
  const venues = (venueRes.data ?? []) as { id: string; name: string; calendar_names: string[] | null; locations: unknown }[];
  const djMap = (djNameRes.error ? [] : (djNameRes.data ?? [])) as CalendarDjName[];
  const tags = (tagRes.data ?? []) as { venue_id: string; location_id: string; weekday: number | null; tag: string }[];
  const shifts: ShiftInput[] = [];
  const meta = new Map<string, ShiftMeta>();
  const feedProblems: MonthNeeds["feedProblems"] = [];
  const seenNight = new Set<string>();
  const feeds = await pool(venues, 4, async (v) => {
    const locs = normalizeLocations(v.locations);
    const names = [...new Set([...locationSearchNames(locs), ...venueSearchNames(v.name, v.calendar_names ?? [], djMap)])].slice(0, 20);
    const none = { nights: [] as CalendarNight[], status: "ok" as const };
    const [feed, past] = names.length ? await Promise.all([fetchVenueNights(names, month, 1), fetchVenueNights(names, addMonths(month, -3), 3)]) : [none, none];
    return { v, locs, feed, past };
  });
  const locName = (locs: VenueLocation[], id: string) => locs.find((l) => l.id === id)?.name ?? null;
  const tagsFor = (venueId: string, locationId: string, date: string) => {
    const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
    return [...new Set(tags.filter((t) => t.venue_id === venueId && (t.location_id === locationId || t.location_id === "") && (t.weekday === null || t.weekday === wd)).map((t) => t.tag))];
  };
  for (const { v, locs, feed } of feeds) {
    if (feed.status !== "ok") feedProblems.push({ venue: v.name, status: feed.status });
    for (const n of feed.nights) {
      if (n.date < first || n.date > last || seenNight.has(n.id)) continue;
      seenNight.add(n.id);
      const locationId = locationForMatched(locs, n.matched) ?? "";
      const g = gigById.get(n.id);
      const state = (g?.state ?? n.state) as ShiftInput["state"];
      const wp = g?.dj_wp_user_id ?? null;
      if (g && g.dj_match === "loose") looseMatches.push({ name: g.dj_name ?? "", wp_user_id: wp, where: `${locName(locs, locationId) ?? v.name} on ${n.date}` });
      const key = `hub:${n.id}:${v.id}:${locationId || "-"}`;
      shifts.push({
        key, source: "hub", nightId: n.id, residencyGigId: null, venueId: v.id, venueName: v.name, locationId, locationName: locName(locs, locationId),
        date: n.date, startsAt: nightWindow(n.date, n.starts_at, n.ends_at, n.all_day).start, endsAt: nightWindow(n.date, n.starts_at, n.ends_at, n.all_day).end, allDay: false, state,
        currentDjId: state === "open" ? null : djForWp(wp), currentDjName: state === "open" ? null : (g?.dj_name ?? n.dj?.name ?? null),
        tags: tagsFor(v.id, locationId, n.date)
      });
      meta.set(key, { key, venueName: v.name, locationName: locName(locs, locationId), feedState: n.state });
    }
  }

  // Who played each venue location: last month, and the two months before (from the shared calendar).
  const lastMonth = addMonths(month, -1);
  const recentPlays = new Map<string, { last: number; older: number }>();
  const djByKey = new Map<string, string>();
  for (const d of djs) if (djKey(d.name)) djByKey.set(djKey(d.name), d.id);
  const djFromText = (...texts: (string | null | undefined)[]): string | null => {
    for (const t of texts) { const hit = djByKey.get(djKey(t)); if (hit) return hit; }
    const mapped = resolveDjName(djMap, ...texts);
    if (mapped) return djByKey.get(djKey(mapped.display_name)) ?? null;
    // "Venue/DJ" titles: try each part after a slash.
    for (const t of texts) for (const part of String(t ?? "").split("/").slice(1)) { const hit = djByKey.get(djKey(part)); if (hit) return hit; }
    return null;
  };
  for (const { v, locs, past } of feeds) {
    const seen = new Set<string>();
    for (const n of past.nights) {
      if (n.state === "open" || seen.has(n.id) || n.date >= first) continue;
      seen.add(n.id);
      const dj = djFromText(n.dj?.name, n.dj_text);
      if (!dj) continue;
      const k = `${v.id}|${locationForMatched(locs, n.matched) ?? ""}|${dj}`;
      const cur = recentPlays.get(k) ?? { last: 0, older: 0 };
      if (n.date.startsWith(lastMonth)) cur.last++; else cur.older++;
      recentPlays.set(k, cur);
      if (locs.length) {
        const vk = `${v.id}||${dj}`;
        const vc = recentPlays.get(vk) ?? { last: 0, older: 0 };
        if (vk !== k) { if (n.date.startsWith(lastMonth)) vc.last++; else vc.older++; recentPlays.set(vk, vc); }
      }
    }
  }

  // CRM recurring-booking nights. Skipped when the same venue location already has a calendar night that date (same night, two records).
  const { data: gigs, error: gErr } = await db
    .from("residency_gigs")
    .select("id, gig_date, start_time, end_time, dj_id, coverage, outcome, off_schedule, residencies(name, venue_id, timezone, venues(name, locations))")
    .gte("gig_date", first)
    .lte("gig_date", addDays(last, 1));
  if (gErr) throw gErr;
  const busy: BusyBlock[] = [];
  type ResGig = { id: string; gig_date: string; start_time: string; end_time: string; dj_id: string | null; coverage: string; outcome: string; off_schedule: boolean; residencies: { name: string; venue_id: string | null; timezone: string; venues: { name: string; locations: unknown } | null } | null };
  for (const g of (gigs ?? []) as unknown as ResGig[]) {
    if (g.outcome !== "scheduled" || g.off_schedule || !g.residencies) continue;
    const r = g.residencies;
    const tz = r.timezone || SCHEDULE_TZ;
    const start = localInstant(g.gig_date, g.start_time.slice(0, 5), tz);
    let end = localInstant(g.gig_date, g.end_time.slice(0, 5), tz);
    if (Date.parse(end) <= Date.parse(start)) end = localInstant(addDays(g.gig_date, 1), g.end_time.slice(0, 5), tz);
    const label = `${r.name} on ${g.gig_date}`;
    if (g.dj_id) busy.push({ djId: g.dj_id, startsAt: start, endsAt: end, label, shiftKey: `res:${g.id}` });
    if (g.gig_date > last) continue;
    const locs = normalizeLocations(r.venues?.locations);
    const locationId = locs.length ? (locationForText(locs, r.name) ?? "") : "";
    const dup = shifts.some((s) => s.source === "hub" && s.venueId === r.venue_id && s.locationId === locationId && s.date === g.gig_date);
    if (dup) continue;
    const key = `res:${g.id}`;
    const state: ShiftInput["state"] = g.dj_id ? (g.coverage === "confirmed" ? "confirmed" : "tagged") : "open";
    shifts.push({
      key, source: "residency", nightId: null, residencyGigId: g.id, venueId: r.venue_id, venueName: r.venues?.name ?? r.name, locationId, locationName: locs.find((l) => l.id === locationId)?.name ?? null,
      date: g.gig_date, startsAt: start, endsAt: end, allDay: false, state, currentDjId: g.dj_id, currentDjName: g.dj_id ? (djNames.get(g.dj_id) ?? null) : null,
      tags: r.venue_id ? tagsFor(r.venue_id, locationId, g.gig_date) : []
    });
    meta.set(key, { key, venueName: r.venues?.name ?? r.name, locationName: locs.find((l) => l.id === locationId)?.name ?? null, feedState: null });
  }

  // Already booked: every Hub gig with a DJ (any venue or event), and CRM bookings with a DJ.
  for (const g of hub.gigs) {
    const dj = djForWp(g.dj_wp_user_id);
    if (!dj || g.state === "open") continue;
    const s = shifts.find((x) => x.nightId === g.id);
    const nw = nightWindow(g.date, g.starts_at, g.ends_at, g.all_day);
    const w = { start: nw.start, end: nw.end };
    busy.push({ djId: dj, startsAt: w.start, endsAt: w.end, label: s ? `${s.locationName ?? s.venueName} on ${g.date}` : `another booked gig on ${g.date}`, shiftKey: s?.key });
  }
  const { data: evs, error: eErr } = await db
    .from("events")
    .select("id, title, dj_id, starts_at, ends_at, status")
    .not("dj_id", "is", null)
    .gte("starts_at", localInstant(addDays(first, -1), "00:00", SCHEDULE_TZ))
    .lte("starts_at", localInstant(addDays(last, 2), "00:00", SCHEDULE_TZ));
  if (eErr) throw eErr;
  for (const e of (evs ?? []) as { id: string; title: string | null; dj_id: string; starts_at: string | null; ends_at: string | null; status: string | null }[]) {
    if (!e.starts_at || ["declined", "cancelled", "canceled", "ended"].includes(String(e.status))) continue;
    busy.push({ djId: e.dj_id, startsAt: e.starts_at, endsAt: e.ends_at ?? new Date(Date.parse(e.starts_at) + 5 * 3600000).toISOString(), label: `a CRM booking (${e.title ?? "event"})` });
  }

  // Venue requests: one-off nights (venue_night_plans) and how often each DJ was asked for.
  const nightRequests = ((planRes.data ?? []) as { venue_id: string; location_id: string | null; night_date: string; dj_request_id: string }[]).map((p) => ({ venueId: p.venue_id, locationId: p.location_id ?? "", date: p.night_date, djId: p.dj_request_id }));
  const requestCounts = new Map<string, number>();
  for (const p of (histRes.data ?? []) as { venue_id: string; location_id: string | null; dj_request_id: string }[]) {
    const k = `${p.venue_id}|${p.location_id ?? ""}|${p.dj_request_id}`;
    requestCounts.set(k, (requestCounts.get(k) ?? 0) + 1);
  }
  for (const r of nightRequests) {
    const k = `${r.venueId}|${r.locationId}|${r.djId}`;
    requestCounts.set(k, (requestCounts.get(k) ?? 0) + 1);
  }

  const locks = new Map<string, { djId: string | null; backupDjId: string | null }>();
  for (const l of (lockRes.data ?? []) as { shift_key: string; dj_id: string | null; backup_dj_id: string | null; locked: boolean; status: string }[]) {
    if (l.locked || l.status === "approved") locks.set(l.shift_key, { djId: l.dj_id, backupDjId: l.backup_dj_id });
  }

  // What still needs the office (links to confirm; nothing is guessed).
  const linkedWp = new Set(links.values());
  const unlinkedAccounts = hub.roster.filter((r) => !linkedWp.has(r.wp_user_id)).map((r) => {
    let suggestedDjId: string | null = null;
    if (emailsByAuthId && r.email) {
      const hit = djRows.find((d) => d.auth_user_id && emailsByAuthId.get(d.auth_user_id) === r.email && !links.has(d.id));
      suggestedDjId = hit?.id ?? null;
    }
    return { ...r, suggestedDjId };
  });
  const unlinkedDjs = djs.filter((d) => d.wpUserId == null).map((d) => ({ id: d.id, name: d.name }));

  const input: DraftInput = {
    month, timeZone: SCHEDULE_TZ, bufferMinutes: DEFAULT_BUFFER_MINUTES, shifts: shifts.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key)), djs, availability, calendarOff, busy,
    demand: ((demandRes.data ?? []) as { venue_id: string; location_id: string | null; dj_id: string; kind: "required" | "preferred"; weekdays: number[] | null }[]).map((d) => ({ venueId: d.venue_id, locationId: d.location_id ?? "", djId: d.dj_id, kind: d.kind, weekdays: d.weekdays })),
    nightRequests, requestCounts, recentPlays, locks
  };
  if (!djs.some((d) => d.wpUserId != null)) {
    throw new Error("No DJs are linked to their members-area accounts yet, so nobody can be scheduled. Open Account links and link them (same-name accounts are linked automatically).");
  }
  return { input, meta, hub, djNames, needs: { unlinkedAccounts, unlinkedDjs, looseMatches, feedProblems, djsWithoutNotes: djs.filter((d) => !place.has(d.id)).length, autoLinked } };
}

/** Make (or remake) the month's draft. Locked and approved rows stay exactly as they are. */
export async function saveDraft(db: SupabaseClient, month: string, m: MonthInput, actor: string): Promise<{ items: DraftItem[]; counts: Record<string, number> }> {
  const items = draftMonth(m.input);
  const byKey = new Map(m.input.shifts.map((s) => [s.key, s]));
  const { data: existing, error: exErr } = await db.from("schedule_items").select("shift_key, locked, status").eq("month", month);
  if (exErr) throw exErr;
  const keep = new Set(((existing ?? []) as { shift_key: string; locked: boolean; status: string }[]).filter((r) => r.locked || r.status === "approved").map((r) => r.shift_key));
  const now = new Date().toISOString();
  const rows = items
    .filter((it) => !keep.has(it.key))
    .map((it) => {
      const s = byKey.get(it.key)!;
      return {
        month, shift_key: it.key, source: s.source, night_id: s.nightId, residency_gig_id: s.residencyGigId, venue_id: s.venueId, location_id: s.locationId,
        shift_date: s.date, starts_at: s.startsAt, ends_at: s.endsAt, status: it.status, dj_id: it.djId, backup_dj_id: it.backupDjId, locked: false,
        availability: it.availability, reasons: it.reasons, blockers: it.blockers,
        info: { venueName: s.venueName, locationName: s.locationName, state: s.state, currentDjName: s.currentDjName, allDay: s.allDay, backupAlsoOn: it.backupAlsoOn, eligible: it.eligibleCount },
        updated_by: actor, updated_at: now
      };
    });
  if (rows.length) {
    const { error } = await db.from("schedule_items").upsert(rows, { onConflict: "month,shift_key" });
    if (error) throw error;
  }
  // Nights no longer on any schedule (moved or removed), unless approved or locked.
  const live = new Set(items.map((i) => i.key));
  const stale = ((existing ?? []) as { shift_key: string }[]).map((r) => r.shift_key).filter((k) => !live.has(k) && !keep.has(k));
  if (stale.length) {
    const { error } = await db.from("schedule_items").delete().eq("month", month).in("shift_key", stale);
    if (error) throw error;
  }
  const counts = {
    proposed: items.filter((i) => i.status === "proposed").length,
    open: items.filter((i) => i.status === "open").length,
    already: items.filter((i) => i.status === "already").length,
    locked: items.filter((i) => i.locked).length,
    assumed: items.filter((i) => i.availability === "Didn't answer").length
  };
  const { error: dErr } = await db.from("schedule_drafts").upsert({ month, generated_at: now, generated_by: actor, counts, needs: m.needs }, { onConflict: "month" });
  if (dErr) throw dErr;
  return { items, counts };
}
