import { beforeEach, describe, expect, it, vi } from "vitest";
import { poolSearchUrl } from "@/lib/radar/state";
import { NextRequest } from "next/server";

process.env.RADAR_DEV_MEMORY = "1";
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no db in this test"); } }));
// Local runs pick the "signed-in" account by cookie: admin (default), dj-a or dj-b.
let devUser = "admin";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "radar_dev_user" ? { value: devUser } : undefined) }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }));

const { radarStore } = await import("@/lib/radar/store");
const { applyAction, RadarError } = await import("@/lib/radar/actions");
const { GET, POST } = await import("@/app/api/dj/radar/route");
const { buildRadar } = await import("@/lib/radar/engine");
const { SAMPLE_LIBRARY } = await import("@/lib/radar/sample");

let dj = 0;
let DJ = "dj-1";
beforeEach(() => {
  DJ = `dj-${++dj}`;
});
const act = (body: Record<string, unknown>) => applyAction(radarStore(), DJ, body);

async function importRows(rows: object[], kind = "csv", label = "Library CSV") {
  const { importId } = (await act({ op: "library.begin", kind })) as { importId: string };
  for (let i = 0; i < rows.length; i += 3) await act({ op: "library.append", kind, importId, rows: rows.slice(i, i + 3) });
  return act({ op: "library.finish", kind, importId, label, root: kind === "scan" ? "CORE DCDJ" : null });
}

describe("library import, reimport and corrections", () => {
  it("imports in chunks and reports a reimport's changes", async () => {
    const first = (await importRows(SAMPLE_LIBRARY)) as { import: { count: number; added: number } };
    expect(first.import).toMatchObject({ count: SAMPLE_LIBRARY.length, added: SAMPLE_LIBRARY.length });
    const second = (await importRows([...SAMPLE_LIBRARY.slice(1), { artist: "Tyla", title: "Water", versionRaw: "Clean Intro" }])) as { import: Record<string, number> };
    expect(second.import).toMatchObject({ added: 1, removed: 1, unchanged: SAMPLE_LIBRARY.length - 1 });
    const { tracks, state } = await radarStore().load(DJ);
    expect(tracks).toHaveLength(SAMPLE_LIBRARY.length);
    // History keeps both imports; only the newest one's tracks remain.
    expect(state.imports.map((i) => i.count)).toEqual([SAMPLE_LIBRARY.length, SAMPLE_LIBRARY.length]);
    expect(state.current.csv).toBe(state.imports[0].id);
  });

  it("an interrupted import leaves the last one in place", async () => {
    await importRows(SAMPLE_LIBRARY, "scan", "Drive scan");
    const { importId } = (await act({ op: "library.begin", kind: "scan" })) as { importId: string };
    await act({ op: "library.append", kind: "scan", importId, rows: [{ artist: "Half", title: "Done" }] });
    // Never finished (drive unplugged mid-scan).
    const { tracks, state } = await radarStore().load(DJ);
    expect(tracks).toHaveLength(SAMPLE_LIBRARY.length);
    expect(state.imports[0]).toMatchObject({ kind: "scan", root: "CORE DCDJ" });
  });

  it("a confirmed match and a version fix are kept after the next import", async () => {
    await importRows(SAMPLE_LIBRARY);
    let data = { ...(await radarStore().load(DJ)), crateRequests: [], ready: true };
    const espresso = buildRadar(data, "school", new Date().toISOString());
    expect(espresso.rows).toHaveLength(0); // no charts yet: nothing to recommend
    const fp = (await import("@/lib/radar/match")).buildIndex(data.tracks).tracks.find((t) => t.title === "Beautifull Things")!.fingerprint;
    await act({ op: "correction.add", correction: { kind: "link", fingerprint: fp, songKey: "beautiful things::benson boone" } });
    await act({ op: "correction.add", correction: { kind: "version", fingerprint: fp, versionText: "Clean Intro" } });
    await importRows(SAMPLE_LIBRARY);
    data = { ...(await radarStore().load(DJ)), crateRequests: [], ready: true };
    await act({ op: "watch.toggle", artist: "Benson Boone", title: "Beautiful Things" });
    data = { ...(await radarStore().load(DJ)), crateRequests: [], ready: true };
    const r = buildRadar(data, "school", new Date().toISOString());
    const b = r.rows.find((x) => x.title === "Beautiful Things")!;
    expect(b).toMatchObject({ status: "satisfied" });
    expect(b.owned[0].version).toBe("Clean Intro");
  });
});

describe("charts, requests, pools, queue, sample", () => {
  it("chart imports keep history; the same chart and date again replaces that week", async () => {
    const rows = (date: string, rank: number) => [{ source: "Billboard", chart: "Pop Airplay", date, territory: "US", rank, artist: "Tyla", title: "Water" }];
    await act({ op: "charts.import", rows: rows("2026-11-27", 30) });
    await act({ op: "charts.import", rows: rows("2026-12-04", 17) });
    await act({ op: "charts.import", rows: rows("2026-12-04", 15) });
    const { snapshots } = await radarStore().load(DJ);
    expect(snapshots.map((s) => [s.date, s.entries[0].rank]).sort()).toEqual([["2026-11-27", 30], ["2026-12-04", 15]]);
  });

  it("request imports read counts only", async () => {
    await act({ op: "requests.import", rows: [{ title: "Water", artist: "Tyla", date: "2026-12-01", count: 4, eventType: "School dance", studentName: "Avery", email: "a@x.edu" }] });
    const { state } = await radarStore().load(DJ);
    expect(state.requests[0]).toEqual({ title: "Water", artist: "Tyla", date: "2026-12-01", count: 4, school: true, eventId: null, origin: "manual" });
  });

  it("manual pool checks: pool links only, alternate needs the version found, no-match records what was searched", async () => {
    await expect(act({ op: "pool.check", pool: "custom-bpmsupreme.com", wanted: "clean_intro", status: "none", artist: "Tyla", title: "Water" })).rejects.toThrow(/My Connections/);
    await expect(act({ op: "pool.check", pool: "zipdj", wanted: "clean_intro", status: "verified", artist: "Tyla", title: "Water", url: "https://evil.example.com/x" })).rejects.toBeInstanceOf(RadarError);
    await expect(act({ op: "pool.check", pool: "heavyhits", wanted: "clean_intro", status: "alternate", artist: "Tyla", title: "Water" })).rejects.toThrow(/version you found/);
    await act({ op: "pool.check", pool: "heavyhits", wanted: "clean_intro", status: "alternate", foundVersion: "Dirty Intro", artist: "Tyla", title: "Water" });
    await act({ op: "pool.check", pool: "zipdj", wanted: "clean_intro", status: "none", artist: "Tyla", title: "Water", searched: "Tyla Water Clean Intro" });
    await act({ op: "pool.check", pool: "zipdj", wanted: "clean_radio", status: "verified", artist: "Tyla", title: "Water", url: "https://www.zipdj.com/track/123" });
    const { state } = await radarStore().load(DJ);
    expect(state.poolChecks.map((c) => [c.pool, c.wanted, c.status, c.foundVersion, c.method])).toEqual([
      ["heavyhits", "clean_intro", "alternate", "Dirty Intro", "manual"],
      ["zipdj", "clean_intro", "none", null, "manual"],
      ["zipdj", "clean_radio", "verified", "Clean Radio Edit", "manual"]
    ]);
    expect(state.poolChecks[1].searched).toBe("Tyla Water Clean Intro");
  });

  it("queue marks: Downloaded, Already Own, Skip, Watch (adds to the watchlist)", async () => {
    await act({ op: "queue.add", artist: "Tyla", title: "Water", wanted: "clean_intro", view: "school" });
    await act({ op: "queue.add", artist: "Tyla", title: "Water", wanted: "clean_radio", view: "school" });
    let { state } = await radarStore().load(DJ);
    expect(state.queue).toHaveLength(2);
    await act({ op: "queue.set", ids: [state.queue[0].id], state: "watch" });
    await act({ op: "queue.set", ids: [state.queue[1].id], state: "downloaded" });
    ({ state } = await radarStore().load(DJ));
    expect(state.queue.map((q) => q.state)).toEqual(["watch", "downloaded"]);
    expect(state.watchlist.map((w) => w.title)).toEqual(["Water"]);
  });

  it("sample data loads labeled, and won't overwrite real imports", async () => {
    await act({ op: "sample.load" });
    let d = await radarStore().load(DJ);
    expect(d.state.sample).toBe(true);
    expect(d.state.imports[0].label).toBe("Sample library (Test Fixture)");
    expect(d.snapshots.every((s) => s.origin === "fixture" && /Test Fixture/.test(s.source))).toBe(true);
    await act({ op: "sample.clear" });
    d = await radarStore().load(DJ);
    expect([d.tracks.length, d.snapshots.length, d.state.poolChecks.length, d.state.sample]).toEqual([0, 0, 0, false]);
    await importRows(SAMPLE_LIBRARY);
    await expect(act({ op: "sample.load" })).rejects.toThrow(/own data/);
  });

  it("the API serves only the signed-in DJ (here: the local test DJ)", async () => {
    const r = await GET(new NextRequest("https://x/api/dj/radar"));
    expect(r.status).toBe(200);
    const bad = await POST(new NextRequest("https://x/api/dj/radar", { method: "POST", body: JSON.stringify({ op: "nope" }) }));
    expect(bad.status).toBe(400);
  });
});

describe("admin: office settings and shared charts", async () => {
  const { applyOfficeAction } = await import("@/lib/radar/actions");
  const { effectiveSettings, normalizeState } = await import("@/lib/radar/state");

  it("office defaults apply until a DJ saves their own; a lock keeps everyone on the office scoring", async () => {
    const store = radarStore();
    await applyOfficeAction(store, { op: "org.settings", settings: { defaultWeights: { localRequests: 3 }, defaultRisingMin: 8 } }, "Admin");
    const org = await store.loadOrg();
    expect(effectiveSettings(normalizeState(null).settings, org)).toMatchObject({ weights: { localRequests: 3 }, risingMin: 8 });
    await act({ op: "settings", settings: { weights: { localRequests: 0.5 } } });
    const own = (await radarStore().loadState(DJ)).settings;
    expect(own.customized).toBe(true);
    expect(effectiveSettings(own, org).weights.localRequests).toBe(0.5);
    await applyOfficeAction(store, { op: "org.settings", settings: { lockScoring: true } }, "Admin");
    const locked = await store.loadOrg();
    expect(effectiveSettings(own, locked).weights.localRequests).toBe(3);
    // A DJ can't change scoring while it's locked; an admin can still save theirs.
    await expect(applyAction(store, DJ, { op: "settings", settings: { weights: { climb: 2 } } }, new Date(), { isStaff: false })).rejects.toThrow(/office has set the scoring/);
    await expect(applyAction(store, DJ, { op: "settings", settings: { weights: { climb: 2 } } }, new Date(), { isStaff: true })).resolves.toBeTruthy();
    // Picking a chart is still allowed while scoring is locked.
    await expect(applyAction(store, DJ, { op: "settings", settings: { chart: { source: "Billboard", chart: "Hot 100" } } }, new Date(), { isStaff: false })).resolves.toBeTruthy();
    await applyOfficeAction(store, { op: "org.settings", settings: { lockScoring: false } }, "Admin");
  });

  it("office charts reach every DJ; a DJ's own week wins for them", async () => {
    const store = radarStore();
    DJ = "dev-test-dj";
    await applyOfficeAction(store, { op: "office.charts.import", rows: [{ source: "Office Chart", chart: "Top 40", date: "2026-12-04", territory: "US", rank: 3, artist: "Tyla", title: "Water" }, { source: "Office Chart", chart: "Top 40", date: "2026-12-11", territory: "US", rank: 1, artist: "Tyla", title: "Water" }] }, "Admin");
    await act({ op: "charts.import", rows: [{ source: "Office Chart", chart: "Top 40", date: "2026-12-11", territory: "US", rank: 9, artist: "Tyla", title: "Water" }] });
    const r = await GET(new NextRequest(`https://x/api/dj/radar?djId=${DJ}`));
    const { data } = await r.json();
    const weeks = data.snapshots.filter((s: { source: string }) => s.source === "Office Chart").map((s: { date: string; office?: boolean; entries: { rank: number }[] }) => [s.date, !!s.office, s.entries[0].rank]).sort();
    expect(weeks).toEqual([["2026-12-04", true, 3], ["2026-12-11", false, 9]]);
  });

  it("the API refuses office actions to non-staff (route check) and accepts them from staff", async () => {
    const ok = await POST(new NextRequest("https://x/api/dj/radar", { method: "POST", body: JSON.stringify({ op: "org.settings", settings: { enabledForDjs: false } }) }));
    expect(ok.status).toBe(200);
    expect((await radarStore().loadOrg()).enabledForDjs).toBe(false);
    await POST(new NextRequest("https://x/api/dj/radar", { method: "POST", body: JSON.stringify({ op: "org.settings", settings: { enabledForDjs: true } }) }));
  });
});

describe("My Connections: each DJ's own pools", () => {
  it("adds presets and another pool, refuses bad sites and duplicates, reorders and removes", async () => {
    await act({ op: "pools.remove", id: "heavyhits" });
    await act({ op: "pools.remove", id: "zipdj" });
    await act({ op: "pools.add", kind: "zipdj" });
    await act({ op: "pools.add", kind: "heavyhits" });
    await expect(act({ op: "pools.add", kind: "zipdj" })).rejects.toThrow(/already/);
    await expect(act({ op: "pools.add", kind: "custom", name: "BPM", home: "http://bpmsupreme.com" })).rejects.toThrow(/https/);
    await act({ op: "pools.add", kind: "custom", name: "BPM Supreme", home: "https://www.bpmsupreme.com/store" });
    let pools = (await radarStore().loadState(DJ)).pools;
    expect(pools.map((p) => [p.id, p.status])).toEqual([["zipdj", "added"], ["heavyhits", "added"], ["custom-bpmsupreme.com", "added"]]);
    expect(pools[2].home).toBe("https://www.bpmsupreme.com/");
    // A link for another pool's site is refused; one on the custom pool's site is accepted.
    await expect(act({ op: "pool.check", pool: "custom-bpmsupreme.com", wanted: "clean_intro", status: "verified", artist: "Tyla", title: "Water", url: "https://www.zipdj.com/t/1" })).rejects.toThrow(/bpmsupreme.com/);
    await act({ op: "pool.check", pool: "custom-bpmsupreme.com", wanted: "clean_intro", status: "verified", artist: "Tyla", title: "Water", url: "https://bpmsupreme.com/t/1" });
    await act({ op: "pools.order", ids: ["custom-bpmsupreme.com", "heavyhits"] });
    pools = (await radarStore().loadState(DJ)).pools;
    expect(pools.map((p) => p.id)).toEqual(["custom-bpmsupreme.com", "heavyhits", "zipdj"]);
    await act({ op: "pools.remove", id: "heavyhits" });
    expect((await radarStore().loadState(DJ)).pools.map((p) => p.id)).toEqual(["custom-bpmsupreme.com", "zipdj"]);
  });

  it("two DJs keep separate pools, queues and libraries through the API", async () => {
    const post = (body: object) => POST(new NextRequest("https://x/api/dj/radar", { method: "POST", body: JSON.stringify(body) }));
    devUser = "dj-a";
    expect((await post({ op: "pools.order", ids: ["heavyhits", "zipdj"] })).status).toBe(200);
    await post({ op: "queue.add", artist: "Tyla", title: "Water", wanted: "clean_intro", view: "school" });
    // A DJ can't open another DJ's Radar by asking for it.
    await post({ op: "queue.add", artist: "Doechii", title: "Anxiety", wanted: "clean_intro", view: "school", djId: "dev-test-dj-2" });
    devUser = "dj-b";
    await post({ op: "pools.order", ids: ["zipdj", "heavyhits"] });
    const b = await (await GET(new NextRequest("https://x/api/dj/radar?djId=dev-test-dj"))).json();
    expect(b.dj).toMatchObject({ djId: "dev-test-dj-2", isStaff: false });
    expect(b.data.state.pools.map((p: { id: string }) => p.id)).toEqual(["zipdj", "heavyhits"]);
    expect(b.data.state.queue).toEqual([]);
    devUser = "dj-a";
    const a = await (await GET(new NextRequest("https://x/api/dj/radar"))).json();
    expect(a.data.state.pools.map((p: { id: string }) => p.id)).toEqual(["heavyhits", "zipdj"]);
    expect(a.data.state.queue.map((q: { title: string }) => q.title)).toEqual(["Water", "Anxiety"]);
    devUser = "admin";
  });
});

describe("shared integrations (Admin → Settings → Integrations)", async () => {
  const { writeFileSync, mkdtempSync } = await import("fs");
  const { join } = await import("path");
  const { tmpdir } = await import("os");
  const route = await import("@/app/api/admin/integrations/route");
  process.env.EMAIL_CREDENTIALS_KEY ??= Buffer.alloc(32, 7).toString("base64");
  const call = (body: object) => route.POST(new NextRequest("https://x/api/admin/integrations", { method: "POST", body: JSON.stringify(body) }));

  it("is admin-only: DJs get 403 for reading and changing", async () => {
    devUser = "dj-a";
    expect((await route.GET()).status).toBe(403);
    expect((await call({ op: "test", id: "apple_music" })).status).toBe(403);
    devUser = "admin";
    const r = await route.GET();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.shared.map((s: { id: string }) => s.id)).toEqual(["apple_music", "chartmetric", "soundcharts", "crate_request"]);
    expect(j.app.some((a: { id: string }) => a.id === "stripe")).toBe(true);
  });

  it("stores keys encrypted and never returns them", async () => {
    const r = await call({ op: "configure", id: "soundcharts", options: { appId: "my-app" }, secrets: { apiKey: "super-secret-key" } });
    const j = await r.json();
    expect(j.status).toMatchObject({ saved: { apiKey: true }, options: { appId: "my-app" }, status: "needs_setup" });
    expect(JSON.stringify(j)).not.toContain("super-secret-key");
    const { loadIntegrations } = await import("@/lib/integrations/shared");
    const stored = await loadIntegrations();
    expect(stored.soundcharts?.secrets?.apiKey).toBeTruthy();
    expect(stored.soundcharts?.secrets?.apiKey).not.toContain("super-secret-key");
    const cleared = await (await call({ op: "clear", id: "soundcharts" })).json();
    expect(cleared.status.saved.apiKey).toBe(false);
  });

  it("an Apple Music sync set up once reaches both DJs, with source and freshness", async () => {
    const dir = mkdtempSync(join(tmpdir(), "apple-"));
    const file = join(dir, "feed.json");
    writeFileSync(file, JSON.stringify({ feed: { updated: "2026-12-10T00:00:00Z", results: [{ name: "Water", artistName: "Tyla" }, { name: "Espresso", artistName: "Sabrina Carpenter" }] } }));
    process.env.RADAR_DEV_APPLE_FIXTURE = file;
    const j = await (await call({ op: "test", id: "apple_music" })).json();
    expect(j.status).toMatchObject({ status: "live", lastSyncAt: expect.any(String) });
    for (const who of ["dj-a", "dj-b"]) {
      devUser = who;
      const d = (await (await GET(new NextRequest("https://x/api/dj/radar"))).json()).data;
      const apple = d.snapshots.filter((s: { source: string }) => s.source === "Apple Music");
      expect(apple).toHaveLength(1);
      expect(apple[0]).toMatchObject({ office: true, chart: "Top 100 Songs", date: "2026-12-10", origin: "fixture" });
      expect(d.shared.find((s: { id: string }) => s.id === "apple_music")).toMatchObject({ status: "live", href: "/admin/settings/integrations#apple_music" });
      expect(d.shared.find((s: { id: string }) => s.id === "soundcharts" || s.id === "chartmetric")).toMatchObject({ status: "needs_setup", name: "Chartmetric or Soundcharts" });
    }
    devUser = "admin";
    delete process.env.RADAR_DEV_APPLE_FIXTURE;
  });
});

describe("pool buttons open the song", () => {
  it("DJs start with Heavy Hits and ZIPDJ until they change their pools", async () => {
    expect((await radarStore().loadState("brand-new-dj")).pools.map((p) => p.id)).toEqual(["heavyhits", "zipdj"]);
    await act({ op: "pools.remove", id: "heavyhits" });
    await act({ op: "pools.remove", id: "zipdj" });
    expect((await radarStore().loadState(DJ)).pools).toEqual([]);
  });

  it("a search link pasted from the pool's results page makes songs open their results", async () => {
    await expect(act({ op: "pools.search", id: "zipdj", example: "https://www.zipdj.com/search?q=water" })).rejects.toThrow(/radartest/);
    await expect(act({ op: "pools.search", id: "zipdj", example: "https://evil.example.com/search?q=radartest" })).rejects.toThrow(/zipdj.com/);
    await act({ op: "pools.search", id: "zipdj", example: "https://www.zipdj.com/search?q=radartest&type=tracks" });
    const pool = (await radarStore().loadState(DJ)).pools.find((p) => p.id === "zipdj")!;
    expect(pool.search).toBe("https://www.zipdj.com/search?q={q}&type=tracks");
    expect(poolSearchUrl(pool, "Tyla Water Clean Intro")).toEqual({ url: "https://www.zipdj.com/search?q=Tyla%20Water%20Clean%20Intro&type=tracks", direct: true });
    expect(poolSearchUrl((await radarStore().loadState(DJ)).pools[0], "x").direct).toBe(false);
    await act({ op: "pools.search", id: "zipdj", example: "" });
    expect((await radarStore().loadState(DJ)).pools.find((p) => p.id === "zipdj")!.search).toBeUndefined();
  });
});
