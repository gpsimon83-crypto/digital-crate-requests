/** Chart history for DJ Drive Radar: positions over time and plain-language movement. */

import { songKey } from "./match";
import type { ChartSnapshot } from "./state";

export interface Standing {
  songKey: string;
  artist: string;
  title: string;
  source: string;
  chart: string;
  territory: string;
  rank: number;
  date: string;
  prevRank: number | null;
  prevDate: string | null;
  /** Days between this snapshot and the one compared against. */
  days: number | null;
  /** Rank by date for this chart (null = not on it that week). */
  history: { date: string; rank: number | null }[];
  status: "no_history" | "new_entry" | "reentry" | "up" | "down" | "same";
  /** Moved into the top 40 since the snapshot compared against. */
  newToTop40: boolean;
  /** Snapshots in a row it moved up. */
  risingStreak: number;
}

export const chartId = (s: { source: string; chart: string; territory: string }) => `${s.source}::${s.chart}::${s.territory}`;

const dayMs = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / dayMs);

/** Snapshots grouped by chart (source + chart + territory), oldest first. Same chart and date twice: the newer import wins. */
export function chartsById(snapshots: ChartSnapshot[]): Map<string, ChartSnapshot[]> {
  const m = new Map<string, Map<string, ChartSnapshot>>();
  for (const s of snapshots) {
    const id = chartId(s);
    const byDate = m.get(id) ?? new Map<string, ChartSnapshot>();
    const prev = byDate.get(s.date);
    if (!prev || prev.importedAt < s.importedAt) byDate.set(s.date, s);
    m.set(id, byDate);
  }
  const out = new Map<string, ChartSnapshot[]>();
  for (const [id, byDate] of m) out.set(id, [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)));
  return out;
}

/** The snapshot to compare against: the latest one at least 4 days older (about a week back), else the one just before. */
function comparisonSnapshot(list: ChartSnapshot[], idx: number): ChartSnapshot | null {
  const cur = list[idx];
  for (let i = idx - 1; i >= 0; i--) if (daysBetween(list[i].date, cur.date) >= 4) return list[i];
  return idx > 0 ? list[idx - 1] : null;
}

/** Where every song on a chart's latest snapshot stands, compared with earlier snapshots. */
export function standings(list: ChartSnapshot[]): Map<string, Standing> {
  const out = new Map<string, Standing>();
  if (!list.length) return out;
  const latestIdx = list.length - 1;
  const latest = list[latestIdx];
  const rankMaps = list.map((s) => {
    const m = new Map<string, number>();
    for (const e of s.entries) {
      const k = songKey(e.artist, e.title);
      if (!m.has(k) || m.get(k)! > e.rank) m.set(k, e.rank);
    }
    return m;
  });
  const cmp = comparisonSnapshot(list, latestIdx);
  const cmpIdx = cmp ? list.indexOf(cmp) : -1;
  for (const e of latest.entries) {
    const k = songKey(e.artist, e.title);
    if (out.has(k)) continue;
    const history = list.map((s, i) => ({ date: s.date, rank: rankMaps[i].get(k) ?? null }));
    const prevRank = cmpIdx >= 0 ? rankMaps[cmpIdx].get(k) ?? null : null;
    const everBefore = rankMaps.slice(0, latestIdx).some((m) => m.has(k));
    let status: Standing["status"];
    if (!cmp) status = "no_history";
    else if (prevRank === null) status = everBefore ? "reentry" : "new_entry";
    else status = e.rank < prevRank ? "up" : e.rank > prevRank ? "down" : "same";
    let streak = 0;
    for (let i = latestIdx; i > 0; i--) {
      const a = rankMaps[i].get(k);
      const b = rankMaps[i - 1].get(k);
      if (a !== undefined && b !== undefined && a < b) streak++;
      else break;
    }
    out.set(k, {
      songKey: k,
      artist: e.artist,
      title: e.title,
      source: latest.source,
      chart: latest.chart,
      territory: latest.territory,
      rank: e.rank,
      date: latest.date,
      prevRank,
      prevDate: cmp?.date ?? null,
      days: cmp ? daysBetween(cmp.date, latest.date) : null,
      history,
      status,
      newToTop40: !!cmp && e.rank <= 40 && (prevRank === null || prevRank > 40),
      risingStreak: streak
    });
  }
  return out;
}

/** "▲13", "▼4", "=", "New entry", "Re-entry", "Not enough history". */
export function movementLabel(s: Standing | null | undefined): string {
  if (!s) return "—";
  switch (s.status) {
    case "no_history":
      return "Not enough history";
    case "new_entry":
      return "New entry";
    case "reentry":
      return "Re-entry";
    case "up":
      return `▲${s.prevRank! - s.rank}`;
    case "down":
      return `▼${s.rank - s.prevRank!}`;
    default:
      return "=";
  }
}

/** Spots gained per ~7 days (0 when not up). */
export function weeklyClimb(s: Standing): number {
  if (s.status !== "up" || s.prevRank === null || !s.days) return 0;
  const gained = s.prevRank - s.rank;
  return s.days <= 9 ? gained : Math.round((gained * 7) / s.days);
}

export function chartLabel(s: { source: string; chart: string; territory: string }) {
  return `${s.source} ${s.chart}${s.territory && s.territory !== "US" ? ` (${s.territory})` : ""}`.trim();
}
