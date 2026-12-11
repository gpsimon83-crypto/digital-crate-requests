/**
 * DJ Drive Radar recommendations: what to download this week, why, which
 * version, and where it's been found. Pure: the same inputs always give the
 * same list, so the page, the tests and any export agree.
 */

import { buildIndex, findDuplicates, findSong, songKey, type LibraryIndex, type ParsedTrack } from "./match";
import { satisfies, versionLabel, VIEWS, WANTED_LABEL, WANTED_SEARCH, type ViewId, type WantedVersion } from "./versions";
import { chartLabel, chartsById, movementLabel, standings, weeklyClimb, type Standing } from "./charts";
import type { Availability, PoolCheck, PoolDef, QueueItem, RadarData, RequestRecord, Weights } from "./state";

export type QueueId = "top40" | "motion" | "better";
export const QUEUE_LABEL: Record<QueueId, string> = { top40: "Top 40 I'm Missing", motion: "Gaining Motion", better: "Need a Better Edit" };

export interface Signal {
  key: keyof Weights;
  label: string;
  points: number;
  weighted: number;
  detail: string;
}

export interface OwnedCopy {
  trackId: string;
  version: string;
  path: string | null;
  source: "csv" | "scan";
}

export interface PoolStatus {
  pool: string;
  /** The DJ's pool (name, site, Added / Connected). */
  def: PoolDef;
  status: Availability;
  check: PoolCheck | null;
}

export interface Recommendation {
  songKey: string;
  artist: string;
  title: string;
  chartRank: number | null;
  chartName: string | null;
  movement: string;
  reasons: string[];
  score: number;
  signals: Signal[];
  owned: OwnedCopy[];
  /** Possible library copies that need a yes/no. */
  uncertain: { trackId: string; fingerprint: string; label: string; note: string }[];
  status: "missing" | "better_edit" | "satisfied";
  need: WantedVersion | null;
  /** Also acceptable / worth grabbing, in order. */
  needAlso: WantedVersion[];
  needLabel: string;
  queues: QueueId[];
  flags: { topGap: boolean; rising: boolean; missingClean: boolean; watch: boolean };
  /** One entry per pool in the DJ's own order; the first is their preferred pool. */
  availability: PoolStatus[];
  searchPhrase: string;
  standing: Standing | null;
  chartsOn: number;
  requests: RequestSummary | null;
}

export interface RequestSummary {
  last30: number;
  prior30: number;
  events: number;
  schoolEvents: number;
}

const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const words = (n: number) => (n <= 10 ? NUM[n] : String(n));
const plural = (n: number, one: string, many = one + "s") => `${words(n)} ${n === 1 ? one : many}`;

const dayMs = 86_400_000;

export function summarizeRequests(records: RequestRecord[], now: string): Map<string, RequestSummary & { artist: string; title: string }> {
  const t = Date.parse(now);
  const out = new Map<string, RequestSummary & { artist: string; title: string; eventKeys: Set<string>; schoolKeys: Set<string> }>();
  for (const r of records) {
    const age = (t - Date.parse(r.date)) / dayMs;
    if (age < 0 || age > 60) continue;
    const k = songKey(r.artist, r.title);
    const s = out.get(k) ?? { last30: 0, prior30: 0, events: 0, schoolEvents: 0, artist: r.artist, title: r.title, eventKeys: new Set(), schoolKeys: new Set() };
    if (age <= 30) s.last30 += r.count;
    else s.prior30 += r.count;
    const ev = r.eventId ?? `${r.date}:${r.origin}`;
    s.eventKeys.add(ev);
    if (r.school) s.schoolKeys.add(ev);
    out.set(k, s);
  }
  for (const s of out.values()) {
    s.events = s.eventKeys.size;
    s.schoolEvents = s.schoolKeys.size;
  }
  return out;
}

export interface RadarResult {
  rows: Recommendation[];
  index: LibraryIndex;
  duplicates: ReturnType<typeof findDuplicates>;
  review: { songKey: string; artist: string; title: string; trackId: string; fingerprint: string; label: string; note: string }[];
  charts: { id: string; label: string; latest: string; snapshots: number; origin: string; office: boolean }[];
  selectedChart: string | null;
  queue: QueueView[];
}

export interface QueueView extends QueueItem {
  found: { path: string | null; version: string } | null;
  /** A pool id of the DJ's, or: not checked yet, checked everywhere with no match, or no pools added. */
  pool: string | "unchecked" | "not_found" | "no_pools";
  availability: PoolStatus[];
  searchPhrase: string;
}

export function searchPhrase(artist: string, title: string, wanted: WantedVersion | null) {
  const a = artist.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i)[0];
  const t = title.replace(/\s*[([].*?(feat|ft|clean|dirty|intro|radio|edit|explicit)[^)\]]*[)\]]/gi, "").trim();
  return [a, t, wanted ? WANTED_SEARCH[wanted] : ""].filter(Boolean).join(" ");
}

function availabilityFor(checks: PoolCheck[], key: string, wanted: WantedVersion | null, pools: PoolDef[]): PoolStatus[] {
  return pools.map((def) => {
    const mine = checks.filter((c) => c.songKey === key && c.pool === def.id && (!wanted || c.wanted === wanted)).sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
    const check = mine[0] ?? null;
    return { pool: def.id, def, status: check ? check.status : "needs_check", check };
  });
}

export function buildRadar(data: RadarData, view: ViewId, now: string): RadarResult {
  const { state } = data;
  const w = state.settings.weights;
  const index = buildIndex(data.tracks, state.corrections);
  const byChart = chartsById(data.snapshots);
  const charts = [...byChart.entries()].map(([id, list]) => ({ id, label: chartLabel(list[0]), latest: list[list.length - 1].date, snapshots: list.length, origin: list[list.length - 1].origin, office: !!list[list.length - 1].office }));
  const usCharts = charts.filter((c) => c.id.endsWith("::US"));
  const wanted = state.settings.chart ? `${state.settings.chart.source}::${state.settings.chart.chart}::US` : null;
  const selectedChart = (wanted && byChart.has(wanted) ? wanted : null) ?? usCharts[0]?.id ?? charts[0]?.id ?? null;

  // Where every song stands on every chart (latest snapshot of each).
  const allStandings = new Map<string, Standing[]>();
  const selected = new Map<string, Standing>();
  for (const [id, list] of byChart) {
    // Only charts updated in the last 21 days count as "this week".
    if ((Date.parse(now) - Date.parse(list[list.length - 1].date)) / dayMs > 21) continue;
    for (const [k, s] of standings(list)) {
      const arr = allStandings.get(k) ?? [];
      arr.push(s);
      allStandings.set(k, arr);
      if (id === selectedChart) selected.set(k, s);
    }
  }
  const allRequests = summarizeRequests([...data.crateRequests, ...state.requests], now);
  const watch = new Map(state.watchlist.map((x) => [x.songKey, x]));

  // Candidates: charted songs, requested songs, watchlist, and anything in the download queue.
  const candidates = new Map<string, { artist: string; title: string }>();
  for (const [k, list] of allStandings) candidates.set(k, { artist: list[0].artist, title: list[0].title });
  for (const [k, r] of allRequests) if (!candidates.has(k)) candidates.set(k, { artist: r.artist, title: r.title });
  for (const x of state.watchlist) if (!candidates.has(x.songKey)) candidates.set(x.songKey, x);
  for (const q of state.queue) if (!candidates.has(q.songKey)) candidates.set(q.songKey, q);

  const def = VIEWS[view];
  const rows: Recommendation[] = [];
  const review: RadarResult["review"] = [];
  for (const [k, c] of candidates) {
    const matches = findSong(index, c.artist, c.title);
    const exact = matches.filter((m) => m.confidence === "exact").map((m) => m.track);
    const unsure = matches.filter((m) => m.confidence === "uncertain");
    for (const u of unsure) review.push({ songKey: k, artist: c.artist, title: c.title, trackId: u.track.id, fingerprint: u.track.fingerprint, label: `${u.track.artist} – ${u.track.title}${u.track.versionRaw ? ` (${u.track.versionRaw})` : ""}`, note: u.note ?? "" });
    const own = (want: WantedVersion) => exact.some((t) => satisfies(t.version, want));
    const satisfied = def.done.some(own);
    const missingWants = def.wants.filter((x) => !own(x));
    const need = satisfied ? null : missingWants[0] ?? null;
    const needAlso = satisfied ? [] : [...missingWants.slice(1), ...def.alsoLookFor.filter((x) => !own(x))];
    const status: Recommendation["status"] = satisfied ? "satisfied" : exact.length ? "better_edit" : "missing";

    const st = selected.get(k) ?? null;
    const sts = allStandings.get(k) ?? [];
    const best = st ?? [...sts].sort((a, b) => a.rank - b.rank)[0] ?? null;
    const req = allRequests.get(k) ?? null;

    // Signals behind the score, each explained.
    const signals: Signal[] = [];
    const add = (key: keyof Weights, label: string, points: number, detail: string) => {
      if (points > 0) signals.push({ key, label, points: Math.round(points * 10) / 10, weighted: Math.round(points * w[key] * 10) / 10, detail });
    };
    if (st && st.rank <= 40) add("chartPosition", "Chart position", ((41 - st.rank) / 40) * 30, `#${st.rank} on ${chartLabel(st)}`);
    const climbs = sts.map((s) => ({ s, c: weeklyClimb(s) })).sort((a, b) => b.c - a.c);
    const topClimb = climbs[0];
    if (topClimb && (topClimb.c > 0 || topClimb.s.risingStreak > 1)) add("climb", "Climbing", Math.min(topClimb.c, 30) + Math.max(0, topClimb.s.risingStreak - 1) * 3, `Up ${topClimb.s.prevRank! - topClimb.s.rank} spots in ${topClimb.s.days} days on ${chartLabel(topClimb.s)}`);
    const newTop = sts.find((s) => s.newToTop40);
    const newEntry = sts.find((s) => s.status === "new_entry");
    if (newTop) add("newEntry", "New entries", 10, `New to the Top 40 on ${chartLabel(newTop)}`);
    else if (newEntry) add("newEntry", "New entries", 8, `New entry on ${chartLabel(newEntry)}`);
    if (sts.length > 1) add("multiSource", "On several charts", (sts.length - 1) * 6, `On ${sts.length} charts this week`);
    if (req) {
      const school = view === "school" ? req.schoolEvents * 2 : 0;
      add("localRequests", "Requests at your events", Math.min(40, req.last30 * 2 + req.events * 3 + school), `${req.last30} requests in 30 days at ${plural(req.events, "event")}`);
    }
    if (watch.has(k)) add("watchlist", "Watchlist", 10, "On your watchlist");
    const score = Math.round(signals.reduce((a, s) => a + s.weighted, 0) * 10) / 10;

    // Plain-language reasons, strongest first.
    const reasons: string[] = [];
    if (topClimb && topClimb.c > 0) reasons.push(`Up ${topClimb.s.prevRank! - topClimb.s.rank} spots in ${topClimb.s.days} days`);
    if (newTop) reasons.push("New to the Top 40");
    else if (newEntry) reasons.push("New entry");
    if (topClimb && topClimb.s.risingStreak >= 2) reasons.push(`Rising ${topClimb.s.risingStreak} weeks in a row`);
    if (sts.length > 1) reasons.push(`On ${sts.length} charts this week`);
    if (req) {
      if (view === "school" && req.schoolEvents >= 2) reasons.push(`Requested at ${words(req.schoolEvents)} recent school events`);
      else if (req.events >= 2) reasons.push(`Requested at ${words(req.events)} of your recent events`);
      else if (req.last30 >= 3) reasons.push(`Requested ${req.last30} times at your events`);
      if (req.prior30 > 0 && req.last30 >= req.prior30 * 2) reasons.push("Requests doubled in the last 30 days");
      else if (req.prior30 === 0 && req.last30 >= 3 && req.events >= 2) reasons.push("New requests this month");
    }
    if (st && st.rank <= 40 && !reasons.length) reasons.push(`#${st.rank} on ${chartLabel(st)}`);
    if (best && best.status === "no_history" && !reasons.some((r) => /Up|New/.test(r))) reasons.push("Not enough history yet to show movement");
    if (watch.has(k)) reasons.push("On your watchlist");
    if (!satisfied && status === "better_edit") {
      const has = [...new Set(exact.map((t) => versionLabel(t.version)))].join(", ");
      reasons.push(`You have ${has}; ${need ? WANTED_LABEL[need] : "a better edit"} is missing`);
    }

    const rising = !!(topClimb && topClimb.c >= state.settings.risingMin) || !!(topClimb && topClimb.s.risingStreak >= 2) || sts.length >= 2 || !!(req && req.events >= 2 && req.last30 >= Math.max(3, req.prior30 * 1.5));
    const queues: QueueId[] = [];
    if (!satisfied && st && st.rank <= 40) queues.push("top40");
    if (!satisfied && (rising || !!newEntry || !!newTop) && !(st && st.rank <= 10 && !rising)) queues.push("motion");
    if (status === "better_edit") queues.push("better");
    const missingClean = exact.length > 0 && !exact.some((t) => t.version.clean === "clean");

    rows.push({
      songKey: k,
      artist: best?.artist ?? c.artist,
      title: best?.title ?? c.title,
      chartRank: st?.rank ?? null,
      chartName: st ? chartLabel(st) : best ? chartLabel(best) : null,
      movement: movementLabel(st ?? best),
      reasons,
      score,
      signals,
      owned: exact.map((t: ParsedTrack) => ({ trackId: t.id, version: versionLabel(t.version), path: t.filePath, source: t.source })),
      uncertain: unsure.map((u) => ({ trackId: u.track.id, fingerprint: u.track.fingerprint, label: `${u.track.artist} – ${u.track.title}`, note: u.note ?? "" })),
      status,
      need,
      needAlso,
      needLabel: need ? WANTED_LABEL[need] + (needAlso.length ? ` (or ${needAlso.map((x) => WANTED_LABEL[x]).join(", ")})` : "") : "Nothing — you have it",
      queues,
      flags: { topGap: !satisfied && !!st && st.rank <= 40, rising, missingClean, watch: watch.has(k) },
      availability: availabilityFor(state.poolChecks, k, need, state.pools),
      searchPhrase: searchPhrase(best?.artist ?? c.artist, best?.title ?? c.title, need),
      standing: st ?? best,
      chartsOn: sts.length,
      requests: req ? { last30: req.last30, prior30: req.prior30, events: req.events, schoolEvents: req.schoolEvents } : null
    });
  }
  rows.sort((a, b) => b.score - a.score || (a.chartRank ?? 999) - (b.chartRank ?? 999) || a.title.localeCompare(b.title));

  // The download queue, with what a rescan actually found.
  const queue: QueueView[] = state.queue.map((q) => {
    const exact = findSong(index, q.artist, q.title).filter((m) => m.confidence === "exact").map((m) => m.track);
    const hit = exact.find((t) => satisfies(t.version, q.wanted)) ?? null;
    const availability = availabilityFor(state.poolChecks, q.songKey, q.wanted, state.pools);
    const verified = availability.find((a) => a.status === "verified");
    const alternate = availability.find((a) => a.status === "alternate");
    const allNone = availability.every((a) => a.status === "none");
    return {
      ...q,
      found: hit ? { path: hit.filePath, version: versionLabel(hit.version) } : null,
      pool: !availability.length ? "no_pools" : verified ? verified.pool : alternate ? alternate.pool : allNone ? "not_found" : "unchecked",
      availability,
      searchPhrase: searchPhrase(q.artist, q.title, q.wanted)
    };
  });

  return { rows, index, duplicates: findDuplicates(index), review, charts, selectedChart, queue };
}

export type Filter = "topGap" | "rising" | "missingClean" | "watch";
export const FILTER_LABEL: Record<Filter, string> = { topGap: "Top-chart gaps", rising: "Rising tracks", missingClean: "Missing clean edits", watch: "Watchlist" };

export function filterRows(rows: Recommendation[], opts: { queue?: QueueId | "all"; filters?: Filter[]; showOwned?: boolean }): Recommendation[] {
  return rows.filter((r) => {
    if (!opts.showOwned && r.status === "satisfied") return false;
    if (opts.queue && opts.queue !== "all" && !r.queues.includes(opts.queue)) return false;
    for (const f of opts.filters ?? []) if (!r.flags[f]) return false;
    return true;
  });
}
