/** Shared types and defaults for DJ Drive Radar (client and server). */

import type { Correction, LibraryTrack } from "./match";
import type { ViewId, WantedVersion } from "./versions";

export type Origin = "manual" | "live" | "fixture";

export const POOLS = {
  heavyhits: { name: "Heavy Hits", home: "https://www.heavyhits.com/", hosts: ["heavyhits.com"] },
  zipdj: { name: "ZIPDJ", home: "https://www.zipdj.com/", hosts: ["zipdj.com"] }
} as const;
export type PoolId = keyof typeof POOLS;
export const POOL_IDS = Object.keys(POOLS) as PoolId[];

/** A link counts as a track page only if it's on that pool's own site. */
export function isPoolUrl(pool: PoolId, url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && POOLS[pool].hosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export type CheckResult = "verified" | "alternate" | "none";
export type Availability = CheckResult | "needs_check";

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  verified: "Verified exact edit",
  alternate: "Alternate edit found",
  needs_check: "Needs pool check",
  none: "No match found"
};

export interface PoolCheck {
  id: string;
  songKey: string;
  pool: PoolId;
  /** The edit that was searched for. */
  wanted: WantedVersion;
  status: CheckResult;
  /** The exact version seen at the pool (for verified and alternate). */
  foundVersion: string | null;
  url: string | null;
  checkedAt: string;
  method: "manual" | "integration" | "fixture";
  searched: string;
}

export type QueueState = "queued" | "downloaded" | "already_own" | "skip" | "watch";
export const QUEUE_STATE_LABEL: Record<QueueState, string> = {
  queued: "To download",
  downloaded: "Downloaded",
  already_own: "Already own",
  skip: "Skipped",
  watch: "Watching"
};

export interface QueueItem {
  id: string;
  songKey: string;
  artist: string;
  title: string;
  wanted: WantedVersion;
  view: ViewId;
  state: QueueState;
  addedAt: string;
  updatedAt: string;
}

export interface WatchItem {
  songKey: string;
  artist: string;
  title: string;
  at: string;
}

export interface ChartEntry {
  rank: number;
  artist: string;
  title: string;
}

export interface ChartSnapshot {
  id: string;
  source: string;
  chart: string;
  territory: string;
  date: string;
  entries: ChartEntry[];
  origin: Origin;
  importedAt: string;
}

/** One event-day of requests for a song: imported from an export, or counted from Crate Request at your own events. */
export interface RequestRecord {
  title: string;
  artist: string;
  date: string;
  count: number;
  school: boolean;
  eventId: string | null;
  origin: Origin | "crate_request";
}

export interface ImportMeta {
  id: string;
  kind: "csv" | "scan";
  label: string;
  at: string;
  count: number;
  origin: Origin;
  /** Folder name for a drive scan. */
  root?: string | null;
  added?: number;
  removed?: number;
  unchanged?: number;
}

export interface Weights {
  chartPosition: number;
  climb: number;
  newEntry: number;
  multiSource: number;
  localRequests: number;
  watchlist: number;
}

export const DEFAULT_WEIGHTS: Weights = { chartPosition: 1, climb: 1, newEntry: 1, multiSource: 1, localRequests: 1.5, watchlist: 1 };

export const WEIGHT_INFO: Record<keyof Weights, { label: string; explain: string }> = {
  chartPosition: { label: "Chart position", explain: "Higher on your selected chart scores more: #1 is worth 30 points, #40 about 1. Below the Top 40 adds nothing here." },
  climb: { label: "Climbing", explain: "1 point per spot gained over about a week (capped at 30), plus 3 for each week in a row it rose." },
  newEntry: { label: "New entries", explain: "10 points for a song new to the Top 40, 8 for a brand-new entry on a chart." },
  multiSource: { label: "On several charts", explain: "6 points for each extra chart or source it's on this week." },
  localRequests: { label: "Requests at your events", explain: "From Crate Request at your own events (or an imported export): 2 per request in the last 30 days, 3 per event, 2 more per school event, capped at 40." },
  watchlist: { label: "Watchlist", explain: "10 points for songs you're watching." }
};

export interface Settings {
  weights: Weights;
  /** The chart for "Top 40 I'm Missing" (source + chart name). */
  chart: { source: string; chart: string } | null;
  /** Spots gained in about a week that count as rising. */
  risingMin: number;
}

export const DEFAULT_SETTINGS: Settings = { weights: DEFAULT_WEIGHTS, chart: null, risingMin: 5 };

export interface RadarState {
  corrections: Correction[];
  queue: QueueItem[];
  watchlist: WatchItem[];
  poolChecks: PoolCheck[];
  settings: Settings;
  imports: ImportMeta[];
  /** The import each library source currently shows (a new one replaces it only when it finishes). */
  current: { csv?: string | null; scan?: string | null };
  requests: RequestRecord[];
  /** Labeled sample data is loaded. */
  sample: boolean;
}

export const EMPTY_STATE: RadarState = {
  corrections: [],
  queue: [],
  watchlist: [],
  poolChecks: [],
  settings: DEFAULT_SETTINGS,
  imports: [],
  current: {},
  requests: [],
  sample: false
};

export function normalizeState(raw: Partial<RadarState> | null | undefined): RadarState {
  const s = raw ?? {};
  return {
    corrections: Array.isArray(s.corrections) ? s.corrections : [],
    queue: Array.isArray(s.queue) ? s.queue : [],
    watchlist: Array.isArray(s.watchlist) ? s.watchlist : [],
    poolChecks: Array.isArray(s.poolChecks) ? s.poolChecks : [],
    settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}), weights: { ...DEFAULT_WEIGHTS, ...(s.settings?.weights ?? {}) } },
    imports: Array.isArray(s.imports) ? s.imports : [],
    current: s.current ?? {},
    requests: Array.isArray(s.requests) ? s.requests : [],
    sample: !!s.sample
  };
}

/** Everything the Radar page needs, in one load. */
export interface RadarData {
  tracks: LibraryTrack[];
  snapshots: ChartSnapshot[];
  state: RadarState;
  /** Requests at this DJ's own events from Crate Request (counts only). */
  crateRequests: RequestRecord[];
  ready: boolean;
  /** Why the data couldn't load (e.g. migration 0081 not run). */
  notice?: string | null;
}
