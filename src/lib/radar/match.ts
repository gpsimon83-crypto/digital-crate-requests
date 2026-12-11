/**
 * Song identity for DJ Drive Radar, kept apart from edit identity
 * (see versions.ts). "Mark Ronson ft. Bruno Mars – Uptown Funk (Clean Intro)"
 * and "Mark Ronson, Bruno Mars – Uptown Funk (feat. Bruno Mars) [Dirty]" are
 * the same song in two versions.
 */

import { parseVersion, versionKey, type Version } from "./versions";

const VERSION_WORDS =
  /\b(clean|dirty|explicit|uncensored|intro|outro|radio|edit|extended|mix|remix|rmx|bootleg|flip|acapella|acappella|instrumental|inst|quick ?hit|hype|transition|club|main|album|version|single|original|redrum|vip|mashup|blend|censored|short|long|12"|in\/out)\b/i;

export function stripDiacritics(s: string) {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

function basic(s: string) {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/\$/g, "s")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Title without feat. credits, version notes, BPM/key tails or track numbers. */
export function titleCore(title: string): string {
  let t = title.replace(/\.(mp3|m4a|wav|aiff?|flac|wma)$/i, "");
  // Bracketed notes: drop when they're feat. credits or version words.
  t = t.replace(/[([{]([^)\]}]*)[)\]}]/g, (m, inner: string) => (/^\s*(feat|ft|featuring|with)\b/i.test(inner) || VERSION_WORDS.test(inner) ? " " : m));
  t = t.replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, "");
  t = t.replace(/\s+-\s+[^-]*$/, (m) => (VERSION_WORDS.test(m) ? "" : m));
  t = t.replace(/\b\d{2,3}\s*(bpm)?\s*$/i, "").replace(/\b(1[0-2]|[1-9])[ab]\s*$/i, "");
  t = t.replace(/^\s*\d{1,3}[\s.\-_]+(?=\D)/, "");
  return basic(t).replace(/^the /, "");
}

/** All credited artists, normalized: "Mark Ronson ft. Bruno Mars" → ["mark ronson", "bruno mars"]. */
export function artistSet(artist: string, title = ""): string[] {
  const featInTitle = /[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/i.exec(title)?.[1] ?? "";
  const raw = `${artist}, ${featInTitle}`;
  const parts = raw
    .split(/\s*(?:,|&|\band\b|\bx\b|\+|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bvs\.?|\/|;)\s*/i)
    .map((p) => basic(p).replace(/^the /, ""))
    .filter((p) => p.length > 0);
  return [...new Set(parts)];
}

export function primaryArtist(artist: string): string {
  return artistSet(artist)[0] ?? basic(artist);
}

/** Song key: core title + first credited artist. Stable across versions and imports. */
export function songKey(artist: string, title: string): string {
  return `${titleCore(title)}::${primaryArtist(artist)}`;
}

/**
 * Fingerprint for one library entry, so corrections survive a reimport and
 * carry over between a CSV and a drive scan of the same file: artist, core
 * title, version and file name (not the folder, so moving a file keeps it).
 */
export function trackFingerprint(t: { artist: string; title: string; filePath?: string | null; versionRaw?: string | null }): string {
  const file = (t.filePath ?? "").split(/[\\/]/).pop() ?? "";
  return [basic(t.artist), titleCore(t.title), versionKey(parseVersion(t.versionRaw, t.title, file)), basic(file.replace(/\.[a-z0-9]{2,4}$/i, ""))].join("|");
}

/** Levenshtein similarity 0..1. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

export interface LibraryTrack {
  id: string;
  source: "csv" | "scan";
  artist: string;
  title: string;
  versionRaw: string | null;
  bpm: number | null;
  filePath: string | null;
  importedAt: string;
}

export interface ParsedTrack extends LibraryTrack {
  fingerprint: string;
  core: string;
  artists: string[];
  version: Version;
  versionKey: string;
  /** Set when a correction changed the version. */
  versionCorrected: boolean;
}

export type Correction =
  | { kind: "link"; fingerprint: string; songKey: string; at: string }
  | { kind: "not_same"; fingerprint: string; songKey: string; at: string }
  | { kind: "version"; fingerprint: string; versionText: string; at: string }
  | { kind: "not_duplicate"; fingerprint: string; other: string; at: string };

export function parseTrack(t: LibraryTrack, corrections: Correction[] = []): ParsedTrack {
  const fingerprint = trackFingerprint(t);
  const fix = corrections.find((c) => c.kind === "version" && c.fingerprint === fingerprint) as Extract<Correction, { kind: "version" }> | undefined;
  const file = (t.filePath ?? "").split(/[\\/]/).pop() ?? "";
  const version = fix ? parseVersion(fix.versionText) : parseVersion(t.versionRaw, t.title, file);
  return {
    ...t,
    fingerprint,
    core: titleCore(t.title),
    artists: artistSet(t.artist, t.title),
    version,
    versionKey: versionKey(version),
    versionCorrected: !!fix
  };
}

export type MatchConfidence = "exact" | "uncertain";

export interface LibraryIndex {
  tracks: ParsedTrack[];
  byCore: Map<string, ParsedTrack[]>;
  corrections: Correction[];
}

/**
 * A CSV and a drive scan often describe the same files. The scan wins: a CSV
 * row is dropped when the scan has the same song and version in a file of the
 * same name (or, for a CSV row without a path, the same song and version).
 */
export function mergeSources(tracks: ParsedTrack[]): ParsedTrack[] {
  const scan = tracks.filter((t) => t.source === "scan");
  if (!scan.length) return tracks;
  const base = (p: string | null) => (p ?? "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const withFile = new Set(scan.map((t) => `${t.core}|${t.artists[0]}|${t.versionKey}|${base(t.filePath)}`));
  const songVersion = new Set(scan.map((t) => `${t.core}|${t.artists[0]}|${t.versionKey}`));
  return tracks.filter((t) => t.source === "scan" || !(t.filePath ? withFile.has(`${t.core}|${t.artists[0]}|${t.versionKey}|${base(t.filePath)}`) : songVersion.has(`${t.core}|${t.artists[0]}|${t.versionKey}`)));
}

export function buildIndex(raw: LibraryTrack[], corrections: Correction[] = []): LibraryIndex {
  const tracks = mergeSources(raw.map((t) => parseTrack(t, corrections)));
  const byCore = new Map<string, ParsedTrack[]>();
  for (const t of tracks) {
    const list = byCore.get(t.core) ?? [];
    list.push(t);
    byCore.set(t.core, list);
  }
  return { tracks, byCore, corrections };
}

export interface SongMatch {
  track: ParsedTrack;
  confidence: MatchConfidence;
  /** Why it's uncertain, in plain words. */
  note: string | null;
}

/**
 * Library copies of one song (any version). Exact = same core title and a
 * shared artist. Uncertain = a near-identical title with a shared artist, or
 * the same title by a different artist (a cover, or a mis-tag). Corrections
 * win: "link" makes a copy exact, "not_same" removes it.
 */
export function findSong(index: LibraryIndex, artist: string, title: string): SongMatch[] {
  const key = songKey(artist, title);
  const core = titleCore(title);
  const artists = artistSet(artist, title);
  const linked = new Set(index.corrections.filter((c) => c.kind === "link" && c.songKey === key).map((c) => c.fingerprint));
  const rejected = new Set(index.corrections.filter((c) => c.kind === "not_same" && c.songKey === key).map((c) => c.fingerprint));
  const out: SongMatch[] = [];
  const seen = new Set<string>();
  const push = (m: SongMatch) => {
    if (seen.has(m.track.id) || rejected.has(m.track.fingerprint)) return;
    seen.add(m.track.id);
    out.push(linked.has(m.track.fingerprint) ? { ...m, confidence: "exact", note: null } : m);
  };
  for (const t of index.tracks) if (linked.has(t.fingerprint)) push({ track: t, confidence: "exact", note: null });
  for (const t of index.byCore.get(core) ?? []) {
    const shared = t.artists.some((a) => artists.includes(a));
    push(shared ? { track: t, confidence: "exact", note: null } : { track: t, confidence: "uncertain", note: `Same title, different artist ("${t.artist}")` });
  }
  if (core.length >= 4) {
    for (const [c, list] of index.byCore) {
      if (c === core || Math.abs(c.length - core.length) > 4) continue;
      const sim = similarity(c, core);
      if (sim < 0.84) continue;
      for (const t of list) if (t.artists.some((a) => artists.includes(a))) push({ track: t, confidence: "uncertain", note: `Similar title ("${t.title}")` });
    }
  }
  return out;
}

export interface DuplicateGroup {
  key: string;
  label: string;
  tracks: ParsedTrack[];
}

/** Same song in the same version more than once (e.g. two copies of the Clean Intro). Different versions are never duplicates. */
export function findDuplicates(index: LibraryIndex): DuplicateGroup[] {
  const groups = new Map<string, ParsedTrack[]>();
  for (const t of index.tracks) {
    const k = `${t.core}::${t.artists[0] ?? ""}::${t.versionKey}`;
    const list = groups.get(k) ?? [];
    list.push(t);
    groups.set(k, list);
  }
  const notDup = index.corrections.filter((c) => c.kind === "not_duplicate") as Extract<Correction, { kind: "not_duplicate" }>[];
  const out: DuplicateGroup[] = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const kept = list.filter((t) => !notDup.some((c) => c.fingerprint === t.fingerprint && list.some((o) => o.fingerprint === c.other)) && !notDup.some((c) => c.other === t.fingerprint && list.some((o) => o.fingerprint === c.fingerprint)));
    if (kept.length >= 2) out.push({ key: k, label: `${list[0].artist} – ${list[0].title}`, tracks: kept });
  }
  return out;
}
