/** Turning imports into stored Radar data (pure; used by the API and the tests). */

import type { ChartRow, LibraryRow, RequestRow } from "./csv";
import { trackFingerprint, type LibraryTrack } from "./match";
import type { ChartSnapshot, Origin, RequestRecord } from "./state";

export const MAX_TRACKS = 60_000;

/** Library rows → tracks, with exact repeats in the same file dropped. */
export function rowsToTracks(rows: LibraryRow[], source: "csv" | "scan", at: string, idFor: (i: number) => string): { tracks: LibraryTrack[]; repeats: number } {
  const seen = new Set<string>();
  const tracks: LibraryTrack[] = [];
  let repeats = 0;
  rows.slice(0, MAX_TRACKS).forEach((r, i) => {
    const t: LibraryTrack = { id: idFor(i), source, artist: r.artist, title: r.title, versionRaw: r.versionRaw, bpm: r.bpm, filePath: r.filePath, importedAt: at };
    const fp = `${trackFingerprint(t)}|${r.filePath ?? ""}`;
    if (seen.has(fp)) {
      repeats++;
      return;
    }
    seen.add(fp);
    tracks.push(t);
  });
  return { tracks, repeats };
}

/** What a reimport changed, by fingerprint (so moving a file keeps it "unchanged" only if its name stayed the same). */
export function importDiff(before: LibraryTrack[], after: LibraryTrack[]) {
  const a = new Set(before.map((t) => trackFingerprint(t)));
  const b = new Set(after.map((t) => trackFingerprint(t)));
  let added = 0;
  let unchanged = 0;
  for (const f of b) if (a.has(f)) unchanged++;
  else added++;
  let removed = 0;
  for (const f of a) if (!b.has(f)) removed++;
  return { added, removed, unchanged };
}

/** Chart rows → one snapshot per source + chart + territory + date. */
export function rowsToSnapshots(rows: ChartRow[], origin: Origin, at: string, idFor: (key: string) => string): ChartSnapshot[] {
  const m = new Map<string, ChartSnapshot>();
  for (const r of rows) {
    const key = `${r.source}::${r.chart}::${r.territory}::${r.date}`;
    const s = m.get(key) ?? { id: idFor(key), source: r.source, chart: r.chart, territory: r.territory, date: r.date, entries: [], origin, importedAt: at };
    s.entries.push({ rank: r.rank, artist: r.artist, title: r.title });
    m.set(key, s);
  }
  for (const s of m.values()) s.entries.sort((a, b) => a.rank - b.rank);
  return [...m.values()];
}

export function rowsToRequests(rows: RequestRow[], origin: Origin): RequestRecord[] {
  return rows.map((r) => ({ title: r.title, artist: r.artist, date: r.date, count: r.count, school: !!r.eventType && /school|prom|homecoming|dance|formal|ball/i.test(r.eventType), eventId: null, origin }));
}

/** Drive status for the last scan: connected, not connected (last scan kept), or never scanned. */
export function driveStatus(lastScan: { at: string; count: number; root?: string | null } | null, probe: "ok" | "missing" | "no_permission" | "unknown") {
  if (!lastScan) return { state: "never" as const, label: "No drive scan yet" };
  const when = new Date(lastScan.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (probe === "missing") return { state: "disconnected" as const, label: `Drive not connected · showing last scan from ${when} (${lastScan.count.toLocaleString()} tracks)` };
  if (probe === "no_permission") return { state: "needs_permission" as const, label: `Allow access to rescan · showing last scan from ${when}` };
  if (probe === "ok") return { state: "connected" as const, label: `Drive connected · last scan ${when} (${lastScan.count.toLocaleString()} tracks)` };
  return { state: "unknown" as const, label: `Last scan ${when} (${lastScan.count.toLocaleString()} tracks)` };
}
