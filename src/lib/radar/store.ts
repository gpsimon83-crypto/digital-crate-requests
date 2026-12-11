/**
 * Where DJ Drive Radar data lives: Supabase in the app (migration 0081), or an
 * in-memory store for local development runs only (RADAR_DEV_MEMORY=1 outside
 * production), so the whole flow can be exercised through the real UI.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { LibraryTrack } from "./match";
import { normalizeOrg, normalizeState, type ChartSnapshot, type OrgSettings, type RadarState } from "./state";

export interface RadarStore {
  load(djId: string): Promise<{ tracks: LibraryTrack[]; snapshots: ChartSnapshot[]; state: RadarState }>;
  loadState(djId: string): Promise<RadarState>;
  tracksFor(djId: string, importIds: string[]): Promise<LibraryTrack[]>;
  saveState(djId: string, state: RadarState): Promise<void>;
  insertTracks(djId: string, importId: string, tracks: LibraryTrack[]): Promise<void>;
  deleteImports(djId: string, importIds: string[]): Promise<void>;
  upsertSnapshots(djId: string, snaps: ChartSnapshot[]): Promise<void>;
  deleteSnapshots(djId: string, filter: { id?: string; origin?: string }): Promise<void>;
  /** Office-wide settings and the charts the office shares with every DJ (migration 0082). */
  loadOrg(): Promise<OrgSettings>;
  saveOrg(org: OrgSettings): Promise<void>;
  officeSnapshots(): Promise<ChartSnapshot[]>;
  upsertOfficeSnapshots(snaps: ChartSnapshot[]): Promise<void>;
  deleteOfficeSnapshot(id: string): Promise<void>;
}

export const memoryMode = () => process.env.RADAR_DEV_MEMORY === "1" && process.env.NODE_ENV !== "production";

const gOrg = globalThis as unknown as { __radarOrg?: { org: OrgSettings; office: ChartSnapshot[] } };
const memOrg = () => (gOrg.__radarOrg ??= { org: normalizeOrg(null), office: [] });

type MemDj = { tracks: (LibraryTrack & { importId: string })[]; snapshots: ChartSnapshot[]; state: RadarState };
const g = globalThis as unknown as { __radarMem?: Map<string, MemDj> };
const mem = (): Map<string, MemDj> => (g.__radarMem ??= new Map<string, MemDj>());
const memDj = (djId: string): MemDj => {
  const m = mem();
  if (!m.has(djId)) m.set(djId, { tracks: [], snapshots: [], state: normalizeState(null) });
  return m.get(djId)!;
};

const memoryStore: RadarStore = {
  async load(djId) {
    const d = memDj(djId);
    const ids = Object.values(d.state.current).filter(Boolean) as string[];
    return { tracks: d.tracks.filter((t) => ids.includes(t.importId)).map(({ importId: _omit, ...t }) => (void _omit, t)), snapshots: structuredClone(d.snapshots), state: structuredClone(d.state) };
  },
  async loadState(djId) {
    return structuredClone(memDj(djId).state);
  },
  async tracksFor(djId, importIds) {
    return memDj(djId).tracks.filter((t) => importIds.includes(t.importId)).map(({ importId: _omit, ...t }) => (void _omit, t));
  },
  async saveState(djId, state) {
    memDj(djId).state = structuredClone(state);
  },
  async insertTracks(djId, importId, tracks) {
    memDj(djId).tracks.push(...tracks.map((t) => ({ ...t, importId })));
  },
  async deleteImports(djId, importIds) {
    const d = memDj(djId);
    d.tracks = d.tracks.filter((t) => !importIds.includes(t.importId));
  },
  async upsertSnapshots(djId, snaps) {
    const d = memDj(djId);
    for (const s of snaps) {
      d.snapshots = d.snapshots.filter((x) => !(x.source === s.source && x.chart === s.chart && x.territory === s.territory && x.date === s.date));
      d.snapshots.push(s);
    }
  },
  async deleteSnapshots(djId, f) {
    const d = memDj(djId);
    d.snapshots = d.snapshots.filter((s) => !((f.id && s.id === f.id) || (f.origin && s.origin === f.origin)));
  },
  async loadOrg() {
    return structuredClone(memOrg().org);
  },
  async saveOrg(org) {
    memOrg().org = structuredClone(org);
  },
  async officeSnapshots() {
    return structuredClone(memOrg().office);
  },
  async upsertOfficeSnapshots(snaps) {
    const m = memOrg();
    for (const s of snaps) {
      m.office = m.office.filter((x) => !(x.source === s.source && x.chart === s.chart && x.territory === s.territory && x.date === s.date));
      m.office.push({ ...s, office: true });
    }
  },
  async deleteOfficeSnapshot(id) {
    memOrg().office = memOrg().office.filter((s) => s.id !== id);
  }
};

type TrackRow = { id: string; source: "csv" | "scan"; artist: string; title: string; version_raw: string | null; bpm: number | null; file_path: string | null; imported_at: string };
type SnapRow = { id: string; source: string; chart: string; territory: string; chart_date: string; entries: ChartSnapshot["entries"]; origin: ChartSnapshot["origin"]; imported_at: string };

const toTrack = (r: TrackRow): LibraryTrack => ({ id: r.id, source: r.source, artist: r.artist, title: r.title, versionRaw: r.version_raw, bpm: r.bpm === null ? null : Number(r.bpm), filePath: r.file_path, importedAt: r.imported_at });

const supabaseStore: RadarStore = {
  async load(djId) {
    const state = await this.loadState(djId);
    const ids = Object.values(state.current).filter(Boolean) as string[];
    const [tracks, snaps] = await Promise.all([this.tracksFor(djId, ids), createAdminClient().from("radar_chart_snapshots").select("id, source, chart, territory, chart_date, entries, origin, imported_at").eq("dj_id", djId).order("chart_date", { ascending: true }).limit(2000)]);
    if (snaps.error) throw snaps.error;
    const snapshots = ((snaps.data ?? []) as SnapRow[]).map((s) => ({ id: s.id, source: s.source, chart: s.chart, territory: s.territory, date: String(s.chart_date).slice(0, 10), entries: s.entries ?? [], origin: s.origin, importedAt: s.imported_at }));
    return { tracks, snapshots, state };
  },
  async loadState(djId) {
    const { data, error } = await createAdminClient().from("radar_state").select("data").eq("dj_id", djId).maybeSingle();
    if (error) throw error;
    return normalizeState((data?.data as Partial<RadarState> | undefined) ?? null);
  },
  async tracksFor(djId, importIds) {
    if (!importIds.length) return [];
    const out: LibraryTrack[] = [];
    const db = createAdminClient();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("radar_library_tracks").select("id, source, artist, title, version_raw, bpm, file_path, imported_at").eq("dj_id", djId).in("import_id", importIds).order("id").range(from, from + 999);
      if (error) throw error;
      out.push(...((data ?? []) as TrackRow[]).map(toTrack));
      if (!data || data.length < 1000) break;
    }
    return out;
  },
  async saveState(djId, state) {
    const { error } = await createAdminClient().from("radar_state").upsert({ dj_id: djId, data: state, updated_at: new Date().toISOString() });
    if (error) throw error;
  },
  async insertTracks(djId, importId, tracks) {
    const db = createAdminClient();
    for (let i = 0; i < tracks.length; i += 1000) {
      const { error } = await db.from("radar_library_tracks").insert(tracks.slice(i, i + 1000).map((t) => ({ dj_id: djId, import_id: importId, source: t.source, artist: t.artist, title: t.title, version_raw: t.versionRaw, bpm: t.bpm, file_path: t.filePath, imported_at: t.importedAt })));
      if (error) throw error;
    }
  },
  async deleteImports(djId, importIds) {
    if (!importIds.length) return;
    const { error } = await createAdminClient().from("radar_library_tracks").delete().eq("dj_id", djId).in("import_id", importIds);
    if (error) throw error;
  },
  async upsertSnapshots(djId, snaps) {
    if (!snaps.length) return;
    const { error } = await createAdminClient()
      .from("radar_chart_snapshots")
      .upsert(snaps.map((s) => ({ dj_id: djId, source: s.source, chart: s.chart, territory: s.territory, chart_date: s.date, entries: s.entries, origin: s.origin, imported_at: s.importedAt })), { onConflict: "dj_id,source,chart,territory,chart_date" });
    if (error) throw error;
  },
  async deleteSnapshots(djId, f) {
    let q = createAdminClient().from("radar_chart_snapshots").delete().eq("dj_id", djId);
    if (f.id) q = q.eq("id", f.id);
    if (f.origin) q = q.eq("origin", f.origin);
    const { error } = await q;
    if (error) throw error;
  },
  async loadOrg() {
    const { data, error } = await createAdminClient().from("platform_settings").select("radar_settings").eq("id", true).maybeSingle();
    // Before migration 0082 there's no column: office defaults apply.
    if (error) return normalizeOrg(null);
    return normalizeOrg((data as { radar_settings?: Partial<OrgSettings> } | null)?.radar_settings ?? null);
  },
  async saveOrg(org) {
    const { error } = await createAdminClient().from("platform_settings").update({ radar_settings: org }).eq("id", true);
    if (error) throw error;
  },
  async officeSnapshots() {
    const { data, error } = await createAdminClient().from("radar_chart_snapshots").select("id, source, chart, territory, chart_date, entries, origin, imported_at").is("dj_id", null).order("chart_date", { ascending: true }).limit(2000);
    if (error) return [];
    return ((data ?? []) as SnapRow[]).map((s) => ({ id: s.id, office: true, source: s.source, chart: s.chart, territory: s.territory, date: String(s.chart_date).slice(0, 10), entries: s.entries ?? [], origin: s.origin, importedAt: s.imported_at }));
  },
  async upsertOfficeSnapshots(snaps) {
    const db = createAdminClient();
    for (const s of snaps) {
      // The office's unique index is partial (dj_id is null), so replace the week by hand.
      const del = await db.from("radar_chart_snapshots").delete().is("dj_id", null).eq("source", s.source).eq("chart", s.chart).eq("territory", s.territory).eq("chart_date", s.date);
      if (del.error) throw del.error;
      const ins = await db.from("radar_chart_snapshots").insert({ dj_id: null, source: s.source, chart: s.chart, territory: s.territory, chart_date: s.date, entries: s.entries, origin: s.origin, imported_at: s.importedAt });
      if (ins.error) throw ins.error;
    }
  },
  async deleteOfficeSnapshot(id) {
    const { error } = await createAdminClient().from("radar_chart_snapshots").delete().is("dj_id", null).eq("id", id);
    if (error) throw error;
  }
};

export function radarStore(): RadarStore {
  return memoryMode() ? memoryStore : supabaseStore;
}

/** True when the error means migration 0081 hasn't been run yet. */
export function missingTables(err: unknown): boolean {
  const m = String((err as { message?: string })?.message ?? err);
  return /radar_(library_tracks|chart_snapshots|state)/.test(m) && /(does not exist|schema cache|relation)/i.test(m);
}
