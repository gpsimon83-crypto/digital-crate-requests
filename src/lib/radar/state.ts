/** Shared types and defaults for DJ Drive Radar (client and server). */

import type { Correction, LibraryTrack } from "./match";
import type { ViewId, WantedVersion } from "./versions";

export type Origin = "manual" | "live" | "fixture";

/** Pools Drive Radar knows how to open. DJs can add any other pool by its website. */
export const POOL_PRESETS = {
  heavyhits: { name: "Heavy Hits", home: "https://www.heavyhits.com/", hosts: ["heavyhits.com"] },
  zipdj: { name: "ZIPDJ", home: "https://www.zipdj.com/", hosts: ["zipdj.com"] }
} as const;
export type PresetId = keyof typeof POOL_PRESETS;
/** @deprecated kept for older imports; pools are per DJ now (RadarState.pools). */
export const POOLS = POOL_PRESETS;
export type PoolId = string;

/**
 * One of a DJ's pools ("My Connections"). "added" = Radar opens the pool's
 * site and the DJ signs in there; "connected" only after a supported account
 * authorization succeeds (no pool offers one yet).
 */
export interface PoolDef {
  id: string;
  kind: PresetId | "custom";
  name: string;
  home: string;
  hosts: string[];
  status: "added" | "connected";
  addedAt: string;
  /** Optional search address with {q} where the search words go, so Radar lands on results. */
  search?: string;
}

/** Where a pool button goes for a search: the pool's search results when its search link is known, else its home page. */
export function poolSearchUrl(pool: PoolDef, phrase: string): { url: string; direct: boolean } {
  if (pool.search && pool.search.includes("{q}")) return { url: pool.search.replace("{q}", encodeURIComponent(phrase)), direct: true };
  return { url: pool.home, direct: false };
}

/**
 * Turns an address copied from a search on the pool's site into a search link.
 * The DJ searches for the word "radartest" there and pastes the address.
 */
export function searchTemplateFrom(pool: { hosts: readonly string[] }, example: string): string | null {
  if (!isPoolUrl(pool, example)) return null;
  const i = example.toLowerCase().indexOf("radartest");
  if (i < 0) return null;
  return example.slice(0, i) + "{q}" + example.slice(i + "radartest".length);
}

export function presetPool(kind: PresetId, at: string): PoolDef {
  const p = POOL_PRESETS[kind];
  return { id: kind, kind, name: p.name, home: p.home, hosts: [...p.hosts], status: "added", addedAt: at };
}

/** A link counts as a track page only if it's on that pool's own site. */
export function isPoolUrl(pool: { hosts: readonly string[] }, url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && pool.hosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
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
  /** Imported by the office for every DJ (migration 0082). */
  office?: boolean;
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
  /** The DJ saved their own scoring (otherwise the office defaults apply). */
  customized?: boolean;
  weights: Weights;
  /** The chart for "Top 40 I'm Missing" (source + chart name). */
  chart: { source: string; chart: string } | null;
  /** Spots gained in about a week that count as rising. */
  risingMin: number;
}

export const DEFAULT_SETTINGS: Settings = { weights: DEFAULT_WEIGHTS, chart: null, risingMin: 5 };

export interface RadarState {
  /** The DJ's pools in their preferred search order (first = preferred). */
  pools: PoolDef[];
  /** The DJ has changed their pools; until then they start with Heavy Hits and ZIPDJ. */
  poolsSet?: boolean;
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
  pools: [],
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
    pools: Array.isArray(s.pools) && (s.pools.length || s.poolsSet) ? s.pools.filter((p) => p && p.id && p.home) : [presetPool("heavyhits", ""), presetPool("zipdj", "")],
    poolsSet: !!s.poolsSet,
    corrections: Array.isArray(s.corrections) ? s.corrections : [],
    queue: Array.isArray(s.queue) ? s.queue : [],
    watchlist: Array.isArray(s.watchlist) ? s.watchlist : [],
    poolChecks: Array.isArray(s.poolChecks) ? s.poolChecks : [],
    settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}), customized: !!s.settings?.customized, weights: { ...DEFAULT_WEIGHTS, ...(s.settings?.weights ?? {}) } },
    imports: Array.isArray(s.imports) ? s.imports : [],
    current: s.current ?? {},
    requests: Array.isArray(s.requests) ? s.requests : [],
    sample: !!s.sample
  };
}

/** Office-wide Drive Radar settings (Admin → Drive Radar → App settings). */
export interface OrgSettings {
  /** DJs can open Drive Radar. Admins always can. */
  enabledForDjs: boolean;
  defaultWeights: Weights;
  defaultRisingMin: number;
  /** Default chart for "Top 40 I'm Missing" when a DJ hasn't picked one. */
  defaultChart: { source: string; chart: string } | null;
  /** DJs use the office scoring and can't change it. */
  lockScoring: boolean;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export const DEFAULT_ORG: OrgSettings = { enabledForDjs: true, defaultWeights: DEFAULT_WEIGHTS, defaultRisingMin: 5, defaultChart: null, lockScoring: false };

export function normalizeOrg(raw: Partial<OrgSettings> | null | undefined): OrgSettings {
  const o = raw ?? {};
  const rising = Number(o.defaultRisingMin);
  return {
    enabledForDjs: o.enabledForDjs !== false,
    defaultWeights: { ...DEFAULT_WEIGHTS, ...(o.defaultWeights ?? {}) },
    defaultRisingMin: Number.isFinite(rising) ? Math.max(1, Math.min(50, Math.round(rising))) : 5,
    defaultChart: o.defaultChart && o.defaultChart.source ? { source: String(o.defaultChart.source), chart: String(o.defaultChart.chart || "Top 40") } : null,
    lockScoring: !!o.lockScoring,
    updatedAt: o.updatedAt ?? null,
    updatedBy: o.updatedBy ?? null
  };
}

/** The scoring and chart a DJ actually gets: theirs, the office defaults, or the office's locked scoring. */
export function effectiveSettings(own: Settings, org: OrgSettings): Settings {
  const useOffice = org.lockScoring || !own.customized;
  return {
    customized: own.customized,
    weights: useOffice ? org.defaultWeights : own.weights,
    risingMin: useOffice ? org.defaultRisingMin : own.risingMin,
    chart: own.chart ?? org.defaultChart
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
  org?: OrgSettings;
  /** Shared feeds (charts, Crate Request) and their status, from Admin → Integrations. */
  shared?: SharedSource[];
}

export interface SharedSource {
  id: string;
  name: string;
  kind: "chart" | "requests";
  status: "live" | "needs_setup" | "error" | "off" | "connected";
  detail: string;
  lastSyncAt: string | null;
  /** Admins: where to manage it. */
  href: string;
}
