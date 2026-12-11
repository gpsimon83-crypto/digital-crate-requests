/** Every change a DJ can make in Drive Radar, validated (used by POST /api/dj/radar). */

import type { ChartRow, LibraryRow, RequestRow } from "./csv";
import { songKey, type Correction } from "./match";
import { importDiff, rowsToRequests, rowsToSnapshots, rowsToTracks } from "./ops";
import { SAMPLE_LIBRARY, sampleCharts, samplePoolChecks, sampleRequests } from "./sample";
import { DEFAULT_WEIGHTS, isPoolUrl, searchTemplateFrom, normalizeOrg, POOL_PRESETS, presetPool, type ImportMeta, type Origin, type OrgSettings, type QueueState, type RadarState, type Settings } from "./state";
import type { RadarStore } from "./store";
import type { PoolDef, PresetId } from "./state";
import { VIEWS, WANTED_LABEL, type ViewId, type WantedVersion } from "./versions";

export class RadarError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const WANTED = Object.keys(WANTED_LABEL) as WantedVersion[];
const STATES: QueueState[] = ["queued", "downloaded", "already_own", "skip", "watch"];
const uid = () => crypto.randomUUID();

function cleanLibraryRows(rows: unknown): LibraryRow[] {
  if (!Array.isArray(rows)) throw new RadarError("rows must be a list");
  if (rows.length > 5000) throw new RadarError("Send at most 5,000 tracks at a time");
  return rows
    .map((r) => r as Record<string, unknown>)
    .map((r) => ({ title: str(r.title), artist: str(r.artist), versionRaw: str(r.versionRaw, 120) || null, bpm: typeof r.bpm === "number" && r.bpm >= 40 && r.bpm <= 250 ? r.bpm : null, filePath: str(r.filePath, 1000) || null }))
    .filter((r) => r.title && r.artist);
}

function cleanWeights(raw: unknown, base: typeof DEFAULT_WEIGHTS) {
  const out = { ...base };
  const w = (raw ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_WEIGHTS) as (keyof typeof DEFAULT_WEIGHTS)[]) {
    const v = Number(w[k]);
    if (w[k] !== undefined && Number.isFinite(v)) out[k] = Math.max(0, Math.min(5, Math.round(v * 10) / 10));
  }
  return out;
}

function cleanChartRows(raw: unknown): ChartRow[] {
  if (!Array.isArray(raw) || raw.length > 20000) throw new RadarError("Send 1 to 20,000 chart rows");
  const rows = (raw as Record<string, unknown>[])
    .map((r): ChartRow => ({ source: str(r.source, 80), chart: str(r.chart, 80) || "Top 40", date: str(r.date, 10), territory: (str(r.territory, 8) || "US").toUpperCase(), rank: Number(r.rank), artist: str(r.artist), title: str(r.title) }))
    .filter((r) => r.source && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isInteger(r.rank) && r.rank >= 1 && r.rank <= 500 && r.artist && r.title);
  if (!rows.length) throw new RadarError("No usable chart rows");
  return rows;
}

/** Office-wide changes. Only staff reach this (checked in the route). */
export async function applyOfficeAction(store: RadarStore, body: Record<string, unknown>, by: string, now = new Date()): Promise<Record<string, unknown>> {
  const at = now.toISOString();
  switch (str(body.op, 40)) {
    case "org.settings": {
      const cur = await store.loadOrg();
      const s = (body.settings ?? {}) as Partial<OrgSettings>;
      const next = normalizeOrg({
        enabledForDjs: s.enabledForDjs === undefined ? cur.enabledForDjs : !!s.enabledForDjs,
        lockScoring: s.lockScoring === undefined ? cur.lockScoring : !!s.lockScoring,
        defaultWeights: cleanWeights(s.defaultWeights, cur.defaultWeights),
        defaultRisingMin: s.defaultRisingMin === undefined ? cur.defaultRisingMin : Number(s.defaultRisingMin),
        defaultChart: s.defaultChart === null ? null : s.defaultChart && str(s.defaultChart.source, 80) ? { source: str(s.defaultChart.source, 80), chart: str(s.defaultChart.chart, 80) || "Top 40" } : cur.defaultChart,
        updatedAt: at,
        updatedBy: by
      });
      await store.saveOrg(next);
      return { org: next };
    }
    case "office.charts.import": {
      const snaps = rowsToSnapshots(cleanChartRows(body.rows), "manual", at, () => uid());
      await store.upsertOfficeSnapshots(snaps);
      return { snapshots: snaps.map((s) => ({ source: s.source, chart: s.chart, territory: s.territory, date: s.date, entries: s.entries.length })) };
    }
    case "office.charts.delete": {
      const id = str(body.id, 60);
      if (!id) throw new RadarError("Which snapshot?");
      await store.deleteOfficeSnapshot(id);
      return { ok: true };
    }
    default:
      throw new RadarError("Unknown office action");
  }
}

export async function applyAction(store: RadarStore, djId: string, body: Record<string, unknown>, now = new Date(), ctx: { isStaff?: boolean } = {}): Promise<Record<string, unknown>> {
  const at = now.toISOString();
  const op = str(body.op, 40);
  const state = await store.loadState(djId);
  const save = async (s: RadarState) => store.saveState(djId, s);

  switch (op) {
    /* ---------- Library: begin → append (chunks) → finish. The current import is replaced only on finish. ---------- */
    case "library.begin": {
      const kind = body.kind === "scan" ? "scan" : "csv";
      return { importId: `${kind}-${uid()}` };
    }
    case "library.append": {
      const importId = str(body.importId, 80);
      const kind = body.kind === "scan" ? "scan" : "csv";
      if (!importId.startsWith(`${kind}-`)) throw new RadarError("Unknown import");
      const { tracks } = rowsToTracks(cleanLibraryRows(body.rows), kind, at, () => uid());
      await store.insertTracks(djId, importId, tracks);
      return { added: tracks.length };
    }
    case "library.finish": {
      const importId = str(body.importId, 80);
      const kind = body.kind === "scan" ? "scan" : "csv";
      if (!importId.startsWith(`${kind}-`)) throw new RadarError("Unknown import");
      const origin: Origin = body.origin === "fixture" ? "fixture" : "manual";
      const prevId = state.current[kind] ?? null;
      const [before, after] = await Promise.all([prevId ? store.tracksFor(djId, [prevId]) : Promise.resolve([]), store.tracksFor(djId, [importId])]);
      const diff = importDiff(before, after);
      const meta: ImportMeta = { id: importId, kind, label: str(body.label, 160) || (kind === "scan" ? "Drive scan" : "Library CSV"), at, count: after.length, origin, root: str(body.root, 200) || null, ...diff };
      const old = state.imports.filter((i) => i.kind === kind && i.id !== importId).map((i) => i.id);
      state.current[kind] = importId;
      state.imports = [meta, ...state.imports.filter((i) => i.id !== importId)].slice(0, 30);
      await save(state);
      await store.deleteImports(djId, old);
      return { import: meta };
    }
    case "library.cancel": {
      const importId = str(body.importId, 80);
      if (importId && !Object.values(state.current).includes(importId)) await store.deleteImports(djId, [importId]);
      return { ok: true };
    }
    case "library.clear": {
      const kind = body.kind === "scan" ? "scan" : "csv";
      const ids = state.imports.filter((i) => i.kind === kind).map((i) => i.id);
      state.current[kind] = null;
      state.imports = state.imports.filter((i) => i.kind !== kind);
      await save(state);
      await store.deleteImports(djId, ids);
      return { ok: true };
    }

    /* ---------- Charts and request counts ---------- */
    case "charts.import": {
      const rows = cleanChartRows(body.rows);
      const snaps = rowsToSnapshots(rows, body.origin === "fixture" ? "fixture" : "manual", at, () => uid());
      await store.upsertSnapshots(djId, snaps);
      return { snapshots: snaps.map((s) => ({ source: s.source, chart: s.chart, territory: s.territory, date: s.date, entries: s.entries.length })) };
    }
    case "charts.delete": {
      const id = str(body.id, 60);
      if (!id) throw new RadarError("Which snapshot?");
      await store.deleteSnapshots(djId, { id });
      return { ok: true };
    }
    case "requests.import": {
      if (!Array.isArray(body.rows) || body.rows.length > 20000) throw new RadarError("Send 1 to 20,000 request rows");
      const rows = (body.rows as Record<string, unknown>[])
        .map((r): RequestRow => ({ title: str(r.title), artist: str(r.artist), date: str(r.date, 10), count: Math.min(10000, Math.floor(Number(r.count))), eventType: str(r.eventType, 60) || null }))
        .filter((r) => r.title && r.artist && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.count >= 1);
      state.requests = [...state.requests.filter((r) => r.origin !== "manual" || body.replace !== true), ...rowsToRequests(rows, "manual")].slice(-50000);
      await save(state);
      return { imported: rows.length };
    }
    case "requests.clear": {
      state.requests = state.requests.filter((r) => r.origin !== "manual");
      await save(state);
      return { ok: true };
    }

    /* ---------- Matching corrections (kept across imports) ---------- */
    case "correction.add": {
      const c = body.correction as Record<string, unknown>;
      const kind = str(c?.kind, 20);
      const fingerprint = str(c?.fingerprint, 1200);
      if (!fingerprint) throw new RadarError("Which track?");
      let fix: Correction;
      if (kind === "link" || kind === "not_same") fix = { kind, fingerprint, songKey: str(c.songKey, 400), at };
      else if (kind === "version") fix = { kind, fingerprint, versionText: str(c.versionText, 80), at };
      else if (kind === "not_duplicate") fix = { kind, fingerprint, other: str(c.other, 1200), at };
      else throw new RadarError("Unknown correction");
      state.corrections = [...state.corrections.filter((x) => !(x.kind === fix.kind && x.fingerprint === fix.fingerprint && JSON.stringify(x) !== JSON.stringify(fix) && (fix.kind === "version" || ("songKey" in x && "songKey" in fix && x.songKey === fix.songKey)))), fix].slice(-5000);
      await save(state);
      return { ok: true };
    }
    case "correction.remove": {
      const fingerprint = str(body.fingerprint, 1200);
      const kind = str(body.kind, 20);
      state.corrections = state.corrections.filter((x) => !(x.fingerprint === fingerprint && (!kind || x.kind === kind)));
      await save(state);
      return { ok: true };
    }

    /* ---------- Download queue and watchlist ---------- */
    case "queue.add": {
      const artist = str(body.artist);
      const title = str(body.title);
      const wanted = str(body.wanted, 20) as WantedVersion;
      const view = (Object.keys(VIEWS) as ViewId[]).includes(body.view as ViewId) ? (body.view as ViewId) : "school";
      if (!artist || !title || !WANTED.includes(wanted)) throw new RadarError("Needs artist, title and a version");
      const key = songKey(artist, title);
      const existing = state.queue.find((q) => q.songKey === key && q.wanted === wanted);
      if (existing) {
        existing.state = "queued";
        existing.updatedAt = at;
      } else state.queue.push({ id: uid(), songKey: key, artist, title, wanted, view, state: "queued", addedAt: at, updatedAt: at });
      await save(state);
      return { ok: true };
    }
    case "queue.set": {
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => str(x, 60)) : [];
      const next = str(body.state, 20) as QueueState;
      if (!ids.length || !STATES.includes(next)) throw new RadarError("Pick items and a state");
      for (const q of state.queue) {
        if (!ids.includes(q.id)) continue;
        q.state = next;
        q.updatedAt = at;
        if (next === "watch" && !state.watchlist.some((w) => w.songKey === q.songKey)) state.watchlist.push({ songKey: q.songKey, artist: q.artist, title: q.title, at });
      }
      await save(state);
      return { ok: true };
    }
    case "queue.remove": {
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => str(x, 60)) : [];
      state.queue = state.queue.filter((q) => !ids.includes(q.id));
      await save(state);
      return { ok: true };
    }
    case "watch.toggle": {
      const artist = str(body.artist);
      const title = str(body.title);
      if (!artist || !title) throw new RadarError("Needs artist and title");
      const key = songKey(artist, title);
      const on = state.watchlist.some((w) => w.songKey === key);
      state.watchlist = on ? state.watchlist.filter((w) => w.songKey !== key) : [...state.watchlist, { songKey: key, artist, title, at }];
      await save(state);
      return { watching: !on };
    }

    /* ---------- My Connections: the DJ's own pools, in their search order ---------- */
    case "pools.add": {
      const kind = str(body.kind, 20);
      let def: PoolDef;
      if (kind in POOL_PRESETS) def = presetPool(kind as PresetId, at);
      else if (kind === "custom") {
        const name = str(body.name, 60);
        let home: URL;
        try {
          home = new URL(str(body.home, 300));
        } catch {
          throw new RadarError("Enter the pool's website, like https://www.example.com");
        }
        if (home.protocol !== "https:" || !name) throw new RadarError("Needs a name and an https:// website");
        const host = home.hostname.replace(/^www\./, "");
        def = { id: `custom-${host}`, kind: "custom", name, home: `${home.origin}/`, hosts: [host], status: "added", addedAt: at };
      } else throw new RadarError("Pick Heavy Hits, ZIPDJ or another pool");
      if (state.pools.some((p) => p.id === def.id)) throw new RadarError(`${def.name} is already in your connections`);
      state.pools = [...state.pools, def].slice(0, 12);
      state.poolsSet = true;
      await save(state);
      return { pool: def };
    }
    case "pools.remove": {
      const id = str(body.id, 80);
      state.pools = state.pools.filter((p) => p.id !== id);
      state.poolsSet = true;
      await save(state);
      return { ok: true };
    }
    case "pools.search": {
      const id = str(body.id, 80);
      const pool = state.pools.find((p) => p.id === id);
      if (!pool) throw new RadarError("That pool isn't in your connections");
      const example = str(body.example, 500);
      if (!example) {
        delete pool.search;
      } else {
        const t = searchTemplateFrom(pool, example);
        if (!t) throw new RadarError(`Search ${pool.name} for the word radartest, then paste the address from that results page (it must be on ${pool.hosts[0]}).`);
        pool.search = t;
      }
      state.poolsSet = true;
      await save(state);
      return { search: pool.search ?? null };
    }
    case "pools.order": {
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => str(x, 80)) : [];
      const byId = new Map(state.pools.map((p) => [p.id, p]));
      const ordered = ids.map((i) => byId.get(i)).filter((p): p is PoolDef => !!p);
      state.pools = [...ordered, ...state.pools.filter((p) => !ids.includes(p.id))];
      state.poolsSet = true;
      await save(state);
      return { pools: state.pools.map((p) => p.id) };
    }

    /* ---------- Pool checks (manual; no pool logins are stored) ---------- */
    case "pool.check": {
      const pool = str(body.pool, 80);
      const wanted = str(body.wanted, 20) as WantedVersion;
      const status = str(body.status, 20);
      const artist = str(body.artist);
      const title = str(body.title);
      const def = state.pools.find((p) => p.id === pool);
      if (!def) throw new RadarError("Add that pool in My Connections first.");
      if (!WANTED.includes(wanted) || !["verified", "alternate", "none"].includes(status) || !artist || !title) throw new RadarError("Needs pool, version, result, artist and title");
      const url = str(body.url, 1000) || null;
      if (url && !isPoolUrl(def, url)) throw new RadarError(`That link isn't on ${def.hosts[0]}. Paste the track page link from ${def.name}.`);
      const foundVersion = str(body.foundVersion, 80) || (status === "verified" ? WANTED_LABEL[wanted] : null);
      if (status === "alternate" && !foundVersion) throw new RadarError("Enter the version you found");
      const key = songKey(artist, title);
      state.poolChecks = [
        ...state.poolChecks.filter((c) => !(c.songKey === key && c.pool === pool && c.wanted === wanted)),
        { id: uid(), songKey: key, pool, wanted, status: status as "verified" | "alternate" | "none", foundVersion: status === "none" ? null : foundVersion, url: status === "none" ? null : url, checkedAt: at, method: "manual" as const, searched: str(body.searched, 300) || `${artist} ${title} ${WANTED_LABEL[wanted]}` }
      ].slice(-10000);
      await save(state);
      return { ok: true };
    }
    case "pool.clear": {
      const id = str(body.id, 60);
      state.poolChecks = state.poolChecks.filter((c) => c.id !== id);
      await save(state);
      return { ok: true };
    }

    /* ---------- Scoring and chart choice ---------- */
    case "settings": {
      const s = (body.settings ?? {}) as Partial<Settings>;
      const scoring = s.weights !== undefined || s.risingMin !== undefined;
      if (scoring && !ctx.isStaff && (await store.loadOrg()).lockScoring) throw new RadarError("The office has set the scoring for everyone. Ask an admin to change it.", 403);
      const weights = cleanWeights(s.weights, state.settings.weights);
      const risingMin = Number(s.risingMin);
      state.settings = {
        customized: scoring ? true : state.settings.customized,
        weights,
        chart: s.chart === null ? null : s.chart && str(s.chart.source, 80) ? { source: str(s.chart.source, 80), chart: str(s.chart.chart, 80) || "Top 40" } : state.settings.chart,
        risingMin: Number.isFinite(risingMin) ? Math.max(1, Math.min(50, Math.round(risingMin))) : state.settings.risingMin
      };
      await save(state);
      return { settings: state.settings };
    }
    case "settings.reset": {
      // Back to the office defaults.
      state.settings = { ...state.settings, customized: false, weights: { ...DEFAULT_WEIGHTS }, risingMin: 5 };
      await save(state);
      return { settings: state.settings };
    }

    /* ---------- Labeled sample data (Test Fixture) ---------- */
    case "sample.load": {
      const real = state.imports.some((i) => i.origin !== "fixture") || state.requests.some((r) => r.origin === "manual");
      if (real && body.force !== true) throw new RadarError("You already have your own data here. Sample data is for trying Radar before you import; clear your imports first.", 409);
      const importId = `csv-${uid()}`;
      const { tracks } = rowsToTracks(SAMPLE_LIBRARY, "csv", at, () => uid());
      await store.insertTracks(djId, importId, tracks);
      await store.upsertSnapshots(djId, rowsToSnapshots(sampleCharts(at), "fixture", at, () => uid()));
      const old = state.imports.filter((i) => i.kind === "csv").map((i) => i.id);
      state.current.csv = importId;
      state.imports = [{ id: importId, kind: "csv", label: "Sample library (Test Fixture)", at, count: tracks.length, origin: "fixture", added: tracks.length, removed: 0, unchanged: 0 }, ...state.imports.filter((i) => i.kind !== "csv")];
      state.requests = [...state.requests.filter((r) => r.origin !== "fixture"), ...rowsToRequests(sampleRequests(at), "fixture")];
      state.poolChecks = [...state.poolChecks.filter((c) => c.method !== "fixture"), ...samplePoolChecks(at).map((c) => ({ ...c, id: uid() }))];
      if (!state.pools.length) state.pools = [presetPool("heavyhits", at), presetPool("zipdj", at)];
      state.sample = true;
      await save(state);
      await store.deleteImports(djId, old);
      return { ok: true };
    }
    case "sample.clear": {
      const fixtureImports = state.imports.filter((i) => i.origin === "fixture").map((i) => i.id);
      for (const k of ["csv", "scan"] as const) if (state.current[k] && fixtureImports.includes(state.current[k]!)) state.current[k] = null;
      state.imports = state.imports.filter((i) => i.origin !== "fixture");
      state.requests = state.requests.filter((r) => r.origin !== "fixture");
      state.poolChecks = state.poolChecks.filter((c) => c.method !== "fixture");
      state.sample = false;
      await save(state);
      await store.deleteImports(djId, fixtureImports);
      await store.deleteSnapshots(djId, { origin: "fixture" });
      return { ok: true };
    }
    default:
      throw new RadarError("Unknown action");
  }
}
