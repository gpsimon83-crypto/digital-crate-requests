/**
 * Monthly DJ Schedule: the drafting rules. Pure and deterministic: the same
 * inputs always give the same draft, and every pick carries the reasons
 * that produced it. No network or database here (see ./data.ts).
 *
 * Who counts as free (the office's rule): a DJ is available unless they
 * marked the day Unavailable in the members area, marked it Limited for
 * hours that don't cover the shift, are posted N/A on the shared calendar,
 * or are already booked (on either site) within the travel buffer. A DJ who
 * didn't answer still counts as available, labelled "Didn't answer".
 *
 * Confirmed and tagged nights are kept as they are; only open nights are
 * drafted. Venue branches stay separate: a shift is venue + location + night.
 */

export type ShiftState = "open" | "tagged" | "confirmed";

export interface ShiftInput {
  key: string;
  source: "hub" | "residency";
  nightId: string | null;
  residencyGigId: string | null;
  venueId: string | null;
  venueName: string;
  locationId: string;
  locationName: string | null;
  /** Local (Wisconsin) date the night belongs to. */
  date: string;
  startsAt: string | null;
  endsAt: string | null;
  allDay: boolean;
  state: ShiftState;
  /** Confirmed or tagged DJ (CRM id when linked). */
  currentDjId: string | null;
  currentDjName: string | null;
  /** Kinds of night (staff tags), matched against DJ strengths. */
  tags: string[];
}

export interface DjInput {
  id: string;
  name: string;
  wpUserId: number | null;
  strengths: string[];
  readiness: "solo_regular" | "busier_room" | "paired" | null;
}

export interface DayAvailability {
  status: "available" | "limited" | "unavailable";
  start: string | null;
  end: string | null;
}

export interface BusyBlock {
  djId: string;
  startsAt: string;
  endsAt: string;
  label: string;
  /** The shift this block is (so a shift never conflicts with itself). */
  shiftKey?: string;
}

export interface DemandInput {
  venueId: string;
  locationId: string;
  djId: string;
  kind: "required" | "preferred";
  weekdays: number[] | null;
}

export interface NightRequest {
  venueId: string;
  locationId: string;
  date: string;
  djId: string;
}

export interface DraftInput {
  month: string;
  timeZone: string;
  bufferMinutes: number;
  shifts: ShiftInput[];
  djs: DjInput[];
  /** wpUserId -> date -> answer */
  availability: Map<number, Map<string, DayAvailability>>;
  /** `${wpUserId}|${date}` posted N/A on the shared calendar */
  calendarOff: Set<string>;
  busy: BusyBlock[];
  demand: DemandInput[];
  nightRequests: NightRequest[];
  /** `${venueId}|${locationId}|${djId}` -> how many nights the venue asked for this DJ (recent) */
  requestCounts: Map<string, number>;
  /**
   * Who actually played each venue location: `${venueId}|${locationId}|${djId}` ->
   * nights last month and nights in the months before. Last month counts most.
   */
  recentPlays?: Map<string, { last: number; older: number }>;
  /** Locked shifts: shiftKey -> DJ (kept as they are). */
  locks: Map<string, { djId: string | null; backupDjId: string | null }>;
}

export interface Reason {
  code: string;
  text: string;
}

export interface DraftItem {
  key: string;
  status: "proposed" | "open" | "already";
  djId: string | null;
  backupDjId: string | null;
  locked: boolean;
  availability: string | null;
  reasons: Reason[];
  blockers: Reason[];
  /** Other shifts that already rely on the backup DJ this month. */
  backupAlsoOn: string[];
  eligibleCount: number;
}

export interface Eligibility {
  ok: boolean;
  label: string;
  why: Reason[];
  explicit: boolean;
}

const DAY = 86400000;

// ---------- time helpers (Wisconsin local time) ----------

function localParts(iso: string, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** Wall-clock time on a local date, as an instant (handles daylight saving). */
export function localInstant(date: string, hhmm: string, tz: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const guess = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), h, m);
  // Shift by the zone's offset at that moment (twice, to settle across a DST change).
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(t).toISOString(), tz);
    const shown = Date.UTC(Number(p.date.slice(0, 4)), Number(p.date.slice(5, 7)) - 1, Number(p.date.slice(8, 10)), 0, 0) + p.minutes * 60000;
    t += guess - shown;
  }
  return new Date(t).toISOString();
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** A shift's window. All-day nights (no times on the calendar) are treated as 5 PM to 3 AM. */
export function shiftWindow(s: Pick<ShiftInput, "date" | "startsAt" | "endsAt" | "allDay">, tz: string): { start: string; end: string; assumed: boolean } {
  if (s.startsAt && !s.allDay) {
    const end = s.endsAt && Date.parse(s.endsAt) > Date.parse(s.startsAt) ? s.endsAt : new Date(Date.parse(s.startsAt) + 5 * 3600000).toISOString();
    return { start: s.startsAt, end, assumed: !s.endsAt };
  }
  return { start: localInstant(s.date, "17:00", tz), end: localInstant(addDays(s.date, 1), "03:00", tz), assumed: true };
}

/** Minutes from the shift date's local midnight (past midnight runs over 1440). */
function minutesFrom(date: string, iso: string, tz: string) {
  const p = localParts(iso, tz);
  const days = Math.round((Date.parse(`${p.date}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY);
  return days * 1440 + p.minutes;
}

function hm(min: number) {
  const m = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function toMin(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

// ---------- rules ----------

/** Can this DJ take this shift? Hard rules only (availability, N/A, double booking). */
export function eligibility(input: DraftInput, shift: ShiftInput, dj: DjInput, extraBusy: BusyBlock[] = []): Eligibility {
  const why: Reason[] = [];
  const w = shiftWindow(shift, input.timeZone);
  let label = "Didn't answer";
  let explicit = false;

  if (dj.wpUserId == null) {
    return { ok: false, label: "Not linked", why: [{ code: "not_linked", text: `${dj.name} isn't linked to a members-area account yet, so their availability can't be read.` }], explicit };
  }
  if (input.calendarOff.has(`${dj.wpUserId}|${shift.date}`)) {
    return { ok: false, label: "N/A on calendar", why: [{ code: "calendar_off", text: `${dj.name} is posted N/A on the calendar that day.` }], explicit };
  }
  const a = input.availability.get(dj.wpUserId)?.get(shift.date);
  if (a?.status === "unavailable") {
    return { ok: false, label: "Unavailable", why: [{ code: "unavailable", text: `${dj.name} marked ${shift.date} unavailable.` }], explicit };
  }
  if (a?.status === "limited") {
    if (!a.start || !a.end) {
      label = "Limited (no times)";
      why.push({ code: "limited_no_times", text: `${dj.name} marked the day Limited without times.` });
    } else {
      const ls = toMin(a.start);
      let le = toMin(a.end);
      if (le <= ls) le += 1440;
      const s = minutesFrom(shift.date, w.start, input.timeZone);
      const e = minutesFrom(shift.date, w.end, input.timeZone);
      if (!(ls <= s && le >= e)) {
        return { ok: false, label: "Limited", why: [{ code: "limited_short", text: `${dj.name} is only free ${hm(ls)}–${hm(le)}, which doesn't cover ${hm(s)}–${hm(e)}.` }], explicit: true };
      }
      label = "Limited (covers it)";
      explicit = true;
    }
  } else if (a?.status === "available") {
    label = "Available";
    explicit = true;
  }

  const buf = input.bufferMinutes * 60000;
  const s0 = Date.parse(w.start) - buf;
  const e0 = Date.parse(w.end) + buf;
  for (const b of [...input.busy, ...extraBusy]) {
    if (b.djId !== dj.id || b.shiftKey === shift.key) continue;
    if (Date.parse(b.startsAt) < e0 && Date.parse(b.endsAt) > s0) {
      return { ok: false, label: "Booked", why: [{ code: "conflict", text: `${dj.name} is already on ${b.label}${input.bufferMinutes ? ` (within the ${input.bufferMinutes}-minute buffer)` : ""}.` }], explicit };
    }
  }
  if (label === "Didn't answer") why.push({ code: "no_answer", text: `${dj.name} didn't answer for ${shift.date}; counted as available.` });
  return { ok: true, label, why, explicit };
}

function demandFor(input: DraftInput, shift: ShiftInput) {
  const day = weekday(shift.date);
  return input.demand.filter(
    (d) => shift.venueId && d.venueId === shift.venueId && (d.locationId === shift.locationId || d.locationId === "") && (!d.weekdays || d.weekdays.includes(day))
  );
}

const PEAK = new Set(["peak_saturday", "peak", "busy_room"]);

function score(input: DraftInput, shift: ShiftInput, dj: DjInput, el: Eligibility, load: number): { points: number; reasons: Reason[] } {
  const reasons: Reason[] = [];
  let points = 0;
  const night = input.nightRequests.find((r) => r.venueId === shift.venueId && r.locationId === shift.locationId && r.date === shift.date && r.djId === dj.id);
  if (night) {
    points += 45;
    reasons.push({ code: "night_request", text: `${shift.locationName ?? shift.venueName} asked for ${dj.name} this night.` });
  }
  const pref = demandFor(input, shift).find((d) => d.kind === "preferred" && d.djId === dj.id);
  if (pref) {
    points += 35;
    reasons.push({ code: "preferred", text: `${shift.locationName ?? shift.venueName} prefers ${dj.name}${pref.weekdays ? " on this night" : ""}.` });
  }
  const played = input.recentPlays?.get(`${shift.venueId}|${shift.locationId}|${dj.id}`) ?? (shift.locationId ? input.recentPlays?.get(`${shift.venueId}||${dj.id}`) : undefined);
  if (played && played.last > 0) {
    points += 30 + Math.min(played.last - 1, 4) * 4;
    reasons.push({ code: "played_last_month", text: `Played here last month (${played.last} night${played.last === 1 ? "" : "s"}).` });
  }
  if (played && played.older > 0) {
    points += Math.min(played.older, 6) * 2;
    reasons.push({ code: "played_before", text: `Played here ${played.older} time${played.older === 1 ? "" : "s"} in the months before.` });
  }
  const asked = input.requestCounts.get(`${shift.venueId}|${shift.locationId}|${dj.id}`) ?? 0;
  if (asked >= 2 && !night) {
    points += Math.min(asked, 6) * 2;
    reasons.push({ code: "asked_before", text: `Requested ${asked} times by this location.` });
  }
  const fits = dj.strengths.filter((t) => shift.tags.includes(t)).slice(0, 2);
  if (fits.length) {
    points += fits.length * 15;
    reasons.push({ code: "fit", text: `Proven for ${fits.map((t) => t.replace(/_/g, " ")).join(" and ")}.` });
  }
  const peak = shift.tags.some((t) => PEAK.has(t));
  if (dj.readiness === "solo_regular" && !peak) {
    points += 12;
    reasons.push({ code: "growth", text: `Marked ready for a regular solo shift: a good fit for this night.` });
  } else if (dj.readiness === "busier_room" && peak) {
    points += 12;
    reasons.push({ code: "growth", text: `Marked ready for a busier room.` });
  }
  if (el.explicit) {
    points += 8;
    reasons.push({ code: "answered", text: el.label === "Available" ? `Marked available.` : `Free for the whole shift.` });
  } else {
    reasons.push({ code: "assumed", text: `Didn't answer for this day; counted as available.` });
  }
  if (load > 0) {
    points -= load * 10;
    reasons.push({ code: "workload", text: `Already has ${load} other night${load > 1 ? "s" : ""} this month.` });
  }
  return { points, reasons };
}

/** The whole month in one pass. Hard-to-fill nights and venue requirements go first. */
export function draftMonth(input: DraftInput): DraftItem[] {
  const tz = input.timeZone;
  const djs = [...input.djs].sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(djs.map((d) => [d.id, d]));
  const items = new Map<string, DraftItem>();
  const placed: BusyBlock[] = [];
  const load = new Map<string, number>();
  const labelOf = (s: ShiftInput) => `${s.locationName ?? s.venueName} on ${s.date}`;
  const addLoad = (id: string | null) => id && load.set(id, (load.get(id) ?? 0) + 1);
  const block = (s: ShiftInput, djId: string): BusyBlock => {
    const w = shiftWindow(s, tz);
    return { djId, startsAt: w.start, endsAt: w.end, label: labelOf(s), shiftKey: s.key };
  };

  // Kept as they are: confirmed and tagged nights, then locked ones.
  for (const s of input.shifts) {
    if (s.state === "open") continue;
    items.set(s.key, {
      key: s.key, status: "already", djId: s.currentDjId, backupDjId: null, locked: false, availability: null, backupAlsoOn: [], eligibleCount: 0,
      reasons: [{ code: s.state, text: s.state === "confirmed" ? `Confirmed in the Availability Hub${s.currentDjName ? ` with ${s.currentDjName}` : ""}.` : `Tagged on the calendar${s.currentDjName ? ` with ${s.currentDjName}` : ""} but not confirmed in the Hub.` }],
      blockers: s.state === "tagged" && !s.currentDjId ? [{ code: "tag_unlinked", text: `The tagged DJ (${s.currentDjName ?? "?"}) isn't linked to a CRM profile.` }] : []
    });
    addLoad(s.currentDjId);
  }
  for (const s of input.shifts) {
    const lock = input.locks.get(s.key);
    if (s.state !== "open" || !lock) continue;
    items.set(s.key, {
      key: s.key, status: lock.djId ? "proposed" : "open", djId: lock.djId, backupDjId: lock.backupDjId, locked: true, availability: null, backupAlsoOn: [], eligibleCount: 0,
      reasons: [{ code: "locked", text: "Locked by staff: kept as it is." }], blockers: []
    });
    if (lock.djId) {
      placed.push(block(s, lock.djId));
      addLoad(lock.djId);
    }
  }

  // Order the rest: venue requirements first, then nights with the fewest free DJs, then by date.
  const open = input.shifts.filter((s) => s.state === "open" && !items.has(s.key));
  const pre = new Map(open.map((s) => [s.key, djs.filter((d) => eligibility(input, s, d).ok).length]));
  const required = (s: ShiftInput) => demandFor(input, s).some((d) => d.kind === "required");
  open.sort((a, b) => Number(required(b)) - Number(required(a)) || (pre.get(a.key)! - pre.get(b.key)!) || a.date.localeCompare(b.date) || a.key.localeCompare(b.key));

  for (const s of open) {
    const req = demandFor(input, s).filter((d) => d.kind === "required");
    const pool = req.length ? djs.filter((d) => req.some((r) => r.djId === d.id)) : djs.filter((d) => d.readiness !== "paired");
    const ranked = pool
      .map((d) => ({ d, el: eligibility(input, s, d, placed) }))
      .filter((x) => x.el.ok)
      .map((x) => ({ ...x, sc: score(input, s, x.d, x.el, load.get(x.d.id) ?? 0) }))
      .sort((a, b) => b.sc.points - a.sc.points || a.d.id.localeCompare(b.d.id));

    if (!ranked.length) {
      const blockers: Reason[] = [];
      if (req.length) {
        for (const r of req) {
          const d = byId.get(r.djId);
          const el = d ? eligibility(input, s, d, placed) : null;
          blockers.push({ code: "required_unavailable", text: `${s.locationName ?? s.venueName} requires ${d?.name ?? "a DJ who isn't in the roster"} here${el && !el.ok ? `: ${el.why[0]?.text ?? el.label}` : "."}` });
        }
      } else {
        const counts = new Map<string, number>();
        for (const d of djs) {
          const el = eligibility(input, s, d, placed);
          if (!el.ok) counts.set(el.label, (counts.get(el.label) ?? 0) + 1);
        }
        blockers.push({ code: "nobody", text: `No DJ is free: ${[...counts].map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ") || "no DJs linked"}.` });
      }
      items.set(s.key, { key: s.key, status: "open", djId: null, backupDjId: null, locked: false, availability: null, reasons: [], blockers, backupAlsoOn: [], eligibleCount: 0 });
      continue;
    }

    const best = ranked[0];
    const reasons = [...(req.length ? [{ code: "required", text: `${s.locationName ?? s.venueName} requires ${best.d.name} here.` }] : []), ...best.sc.reasons];
    placed.push(block(s, best.d.id));
    addLoad(best.d.id);

    // Backup: the next free DJ, paired-set DJs included.
    const backup = djs
      .filter((d) => d.id !== best.d.id && eligibility(input, s, d, placed.filter((p) => p.shiftKey !== s.key)).ok)
      .map((d) => ({ d, sc: score(input, s, d, eligibility(input, s, d, placed), load.get(d.id) ?? 0) }))
      .sort((a, b) => b.sc.points - a.sc.points || a.d.id.localeCompare(b.d.id))[0];

    items.set(s.key, {
      key: s.key, status: "proposed", djId: best.d.id, backupDjId: backup?.d.id ?? null, locked: false, availability: best.el.label,
      reasons, blockers: [], backupAlsoOn: [], eligibleCount: ranked.length
    });
  }

  // For each backup, the other nights that already rely on that DJ.
  const relyOn = new Map<string, string[]>();
  for (const s of input.shifts) {
    const it = items.get(s.key);
    if (it?.djId) relyOn.set(it.djId, [...(relyOn.get(it.djId) ?? []), labelOf(s)]);
  }
  for (const it of items.values()) if (it.backupDjId) it.backupAlsoOn = relyOn.get(it.backupDjId) ?? [];

  return input.shifts.map((s) => items.get(s.key)!).filter(Boolean);
}

/** A staff swap: is this DJ free for this shift, given everything else in the draft? */
export function checkManualPick(input: DraftInput, shiftKey: string, djId: string, draft: { key: string; djId: string | null }[]): Eligibility {
  const shift = input.shifts.find((s) => s.key === shiftKey);
  const dj = input.djs.find((d) => d.id === djId);
  if (!shift || !dj) return { ok: false, label: "Unknown", why: [{ code: "unknown", text: "That shift or DJ isn't in this month." }], explicit: false };
  const others: BusyBlock[] = draft
    .filter((d) => d.djId && d.key !== shiftKey)
    .map((d): BusyBlock | null => {
      const s = input.shifts.find((x) => x.key === d.key);
      if (!s) return null;
      const w = shiftWindow(s, input.timeZone);
      return { djId: d.djId!, startsAt: w.start, endsAt: w.end, label: `${s.locationName ?? s.venueName} on ${s.date} (in this draft)`, shiftKey: s.key };
    })
    .filter((b): b is BusyBlock => !!b);
  return eligibility(input, shift, dj, others);
}
