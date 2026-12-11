import { describe, expect, it } from "vitest";
import { buildRadar, filterRows } from "@/lib/radar/engine";
import { rowsToTracks, rowsToSnapshots, rowsToRequests, importDiff, driveStatus } from "@/lib/radar/ops";
import { SAMPLE_LIBRARY, sampleCharts, sampleRequests, samplePoolChecks } from "@/lib/radar/sample";
import { normalizeState, presetPool, type RadarData, type QueueItem } from "@/lib/radar/state";
import { songKey } from "@/lib/radar/match";
import { parseLibraryCsv, parseChartCsv, parseRequestCsv, toCsv } from "@/lib/radar/csv";
import { chartsById, standings, movementLabel } from "@/lib/radar/charts";

const NOW = "2026-12-11T12:00:00Z";
let n = 0;
const id = () => `id${++n}`;

function data(over: Partial<RadarData> = {}, stateOver = {}): RadarData {
  return {
    tracks: rowsToTracks(SAMPLE_LIBRARY, "csv", NOW, id).tracks,
    snapshots: rowsToSnapshots(sampleCharts(NOW), "fixture", NOW, id),
    crateRequests: [],
    state: normalizeState({ requests: rowsToRequests(sampleRequests(NOW), "fixture"), poolChecks: samplePoolChecks(NOW).map((c) => ({ ...c, id: id() })), pools: [presetPool("heavyhits", NOW), presetPool("zipdj", NOW)], ...stateOver }),
    ready: true,
    ...over
  };
}
const row = (r: ReturnType<typeof buildRadar>, title: string) => r.rows.find((x) => x.title === title)!;

describe("DJ Drive Radar recommendations (Test Fixture data)", () => {
  it("a US Top 40 song missing from the drive is in Top 40 I'm Missing", () => {
    const r = buildRadar(data(), "school", NOW);
    const s = row(r, "Sports Car");
    expect(s).toMatchObject({ status: "missing", chartRank: 2, need: "clean_intro", needAlso: ["clean_radio"], movement: "▲4" });
    expect(s.queues).toContain("top40");
    expect(s.reasons[0]).toBe("Up 4 spots in 7 days");
  });

  it("a track rising across snapshots outside the Top 40 is Gaining Motion, not Top 40", () => {
    const r = buildRadar(data(), "bar", NOW);
    const o = row(r, "Ordinary");
    expect(o.chartRank).toBe(47);
    expect(o.queues).toEqual(["motion"]);
    expect(o.reasons).toEqual(expect.arrayContaining(["Up 14 spots in 7 days", "Rising 2 weeks in a row", "On 2 charts this week"]));
    expect(o.flags.rising).toBe(true);
  });

  it("strong requests at school events beat a low national rank", () => {
    const r = buildRadar(data(), "school", NOW);
    const b = row(r, "Beautiful Things");
    expect(b.chartRank).toBe(68);
    expect(b.movement).toBe("▼2");
    expect(b.reasons).toContain("Requested at four recent school events");
    expect(b.queues).toContain("motion");
    expect(b.score).toBeGreaterThan(row(r, "Ordinary").score);
    // The library copy is "Beautifull Things": an uncertain match, so it isn't counted as owned until confirmed.
    expect(b.status).toBe("missing");
    expect(b.uncertain[0].note).toMatch(/Similar title/);
    expect(r.review.some((x) => x.songKey === b.songKey)).toBe(true);
  });

  it("owning the explicit copy: School Clean needs the clean intro (then clean radio); Bar needs an intro", () => {
    const school = row(buildRadar(data(), "school", NOW), "Espresso");
    expect(school).toMatchObject({ status: "better_edit", need: "clean_intro", needAlso: ["clean_radio"] });
    expect(school.flags.missingClean).toBe(true);
    expect(school.queues).toEqual(["top40", "better"]);
    expect(school.owned.map((o) => o.version)).toEqual(["Explicit"]);
    expect(school.reasons).toContain("You have Explicit; Clean Intro is missing");
    const bar = row(buildRadar(data(), "bar", NOW), "Espresso");
    expect(bar).toMatchObject({ status: "better_edit", need: "intro", needAlso: ["extended", "remix"] });
  });

  it("each view counts the right versions as done", () => {
    const school = buildRadar(data(), "school", NOW);
    const bar = buildRadar(data(), "bar", NOW);
    // Dirty intro: fine for a bar, not for a school.
    expect(row(bar, "luther").status).toBe("satisfied");
    expect(row(school, "luther")).toMatchObject({ status: "better_edit", need: "clean_intro" });
    // Clean radio edit owned: school still wants the clean intro, and doesn't ask for the radio edit again.
    expect(row(school, "Pink Pony Club")).toMatchObject({ status: "better_edit", need: "clean_intro", needAlso: [] });
    // Clean intro owned: done for both.
    expect(row(school, "Uptown Funk").status).toBe("satisfied");
    expect(row(bar, "Uptown Funk").status).toBe("satisfied");
    expect(filterRows(school.rows, {}).some((x) => x.title === "Uptown Funk")).toBe(false);
  });

  it("explains movement: New to the Top 40, New entry, Not enough history", () => {
    const r = buildRadar(data(), "bar", NOW);
    expect(row(r, "Anxiety").reasons).toContain("New to the Top 40");
    expect(row(r, "That's So True").movement).toBe("New entry");
    const only = chartsById(rowsToSnapshots(sampleCharts(NOW).filter((c) => c.source.startsWith("Sample Radio")), "fixture", NOW, id));
    const st = standings([...only.values()][0]);
    expect(movementLabel([...st.values()][0])).toBe("Not enough history");
  });

  it("weights are adjustable and each signal is explained", () => {
    const base = row(buildRadar(data(), "school", NOW), "Beautiful Things");
    expect(base.signals.find((s) => s.key === "localRequests")?.detail).toMatch(/requests in 30 days at four events/);
    const off = row(buildRadar(data({}, { settings: { weights: { localRequests: 0 } } }), "school", NOW), "Beautiful Things");
    expect(off.score).toBeLessThan(base.score);
  });

  it("filters: top-chart gaps, rising, missing clean edits, watchlist", () => {
    const r = buildRadar(data({}, { watchlist: [{ songKey: songKey("Doechii", "Anxiety"), artist: "Doechii", title: "Anxiety", at: NOW }] }), "school", NOW);
    expect(filterRows(r.rows, { filters: ["missingClean"] }).map((x) => x.title).sort()).toEqual(["Espresso", "luther"]);
    expect(filterRows(r.rows, { filters: ["watch"] }).map((x) => x.title)).toEqual(["Anxiety"]);
    expect(filterRows(r.rows, { filters: ["topGap"] }).every((x) => (x.chartRank ?? 99) <= 40)).toBe(true);
    expect(filterRows(r.rows, { queue: "better" }).map((x) => x.title).sort()).toEqual(["Espresso", "Pink Pony Club", "luther"]);
  });
});

describe("pool availability and the download queue", () => {
  const q = (title: string, artist: string, wanted: QueueItem["wanted"]): QueueItem => ({ id: id(), songKey: songKey(artist, title), artist, title, wanted, view: "school", state: "queued", addedAt: NOW, updatedAt: NOW });

  it("shows verified, alternate, no match and needs-check, separately from priority", () => {
    const r = buildRadar(data(), "school", NOW);
    const sc = row(r, "Sports Car").availability;
    expect(sc.map((a) => [a.pool, a.status])).toEqual([["heavyhits", "verified"], ["zipdj", "needs_check"]]);
    const es = row(r, "Espresso").availability;
    expect(es.find((a) => a.pool === "zipdj")).toMatchObject({ status: "verified", check: { foundVersion: "Clean Intro", method: "fixture" } });
    const ax = row(r, "Anxiety").availability;
    expect(ax.map((a) => a.status)).toEqual(["none", "alternate"]);
    expect(ax[1].check).toMatchObject({ foundVersion: "Dirty Intro", searched: "Doechii Anxiety Clean Intro" });
  });

  it("groups the queue by pool", () => {
    const st = { queue: [q("Sports Car", "Tate McRae", "clean_intro"), q("Espresso", "Sabrina Carpenter", "clean_intro"), q("Anxiety", "Doechii", "clean_intro"), q("That's So True", "Gracie Abrams", "clean_intro")] };
    const r = buildRadar(data({}, st), "school", NOW);
    expect(r.queue.map((x) => [x.title, x.pool])).toEqual([["Sports Car", "heavyhits"], ["Espresso", "zipdj"], ["Anxiety", "zipdj"], ["That's So True", "unchecked"]]);
    expect(r.queue[0].searchPhrase).toBe("Tate McRae Sports Car Clean Intro");
  });

  it("follows each DJ's own pool order: the same song lists their preferred pool first", () => {
    const a = buildRadar(data({}, { pools: [presetPool("heavyhits", NOW), presetPool("zipdj", NOW)] }), "school", NOW);
    const b = buildRadar(data({}, { pools: [presetPool("zipdj", NOW), presetPool("heavyhits", NOW)] }), "school", NOW);
    expect(row(a, "That's So True").availability[0].def.name).toBe("Heavy Hits");
    expect(row(b, "That's So True").availability[0].def.name).toBe("ZIPDJ");
    const st = { queue: [q("That's So True", "Gracie Abrams", "clean_intro")] };
    const c = buildRadar(data({}, { ...st, pools: [], poolsSet: true }), "school", NOW);
    expect(c.queue[0].pool).toBe("no_pools");
    expect(row(c, "Sports Car").availability).toEqual([]);
  });

  it("a downloaded clean radio edit resolves the clean-radio request and leaves the clean-intro request open", () => {
    const items = [q("Espresso", "Sabrina Carpenter", "clean_radio"), q("Espresso", "Sabrina Carpenter", "clean_intro")];
    const before = buildRadar(data({}, { queue: items }), "school", NOW);
    expect(before.queue.every((x) => x.found === null)).toBe(true);
    // Rescan: the clean radio edit is now on the drive.
    const lib = [...SAMPLE_LIBRARY, { artist: "Sabrina Carpenter", title: "Espresso (Clean)", versionRaw: null, bpm: 104, filePath: "/Music/Downloads/Sabrina Carpenter - Espresso (Clean).mp3" }];
    const after = buildRadar(data({ tracks: rowsToTracks(lib, "scan", NOW, id).tracks }, { queue: items }), "school", NOW);
    expect(after.queue.find((x) => x.wanted === "clean_radio")?.found).toMatchObject({ version: "Clean Radio Edit", path: "/Music/Downloads/Sabrina Carpenter - Espresso (Clean).mp3" });
    expect(after.queue.find((x) => x.wanted === "clean_intro")?.found).toBeNull();
    // And the recommendation still asks for the clean intro.
    expect(row(after, "Espresso")).toMatchObject({ need: "clean_intro", needAlso: [] });
  });
});

describe("library intake", () => {
  const csv = toCsv([["Title", "Artist", "Version", "BPM", "File Path"], ...SAMPLE_LIBRARY.map((r) => [r.title, r.artist, r.versionRaw, r.bpm, r.filePath])]);

  it("imports a CSV with title, artist and optional version, BPM and path", () => {
    const p = parseLibraryCsv(csv);
    expect(p.rows).toHaveLength(SAMPLE_LIBRARY.length);
    expect(p.rows[0]).toMatchObject({ title: "Espresso", artist: "Sabrina Carpenter", versionRaw: "Explicit", bpm: 104 });
    expect(parseLibraryCsv("Song,Artist\nGolden,HUNTR/X\n,Nobody\n").problems[0].message).toMatch(/Missing title or artist/);
    expect(parseLibraryCsv("Name;Performer\nWater;Tyla").rows[0]).toMatchObject({ title: "Water", artist: "Tyla" });
  });

  it("a reimport reports what changed; exact repeats in a file are dropped", () => {
    const first = rowsToTracks(parseLibraryCsv(csv).rows, "csv", NOW, id).tracks;
    const again = rowsToTracks([...parseLibraryCsv(csv).rows, parseLibraryCsv(csv).rows[0]], "csv", NOW, id);
    expect(again.repeats).toBe(1);
    expect(importDiff(first, again.tracks)).toEqual({ added: 0, removed: 0, unchanged: first.length });
    const less = again.tracks.slice(1);
    expect(importDiff(first, less)).toMatchObject({ removed: 1, unchanged: first.length - 1 });
  });

  it("finds the duplicate clean intro in the sample", () => {
    const r = buildRadar(data(), "school", NOW);
    expect(r.duplicates.map((d) => d.label)).toEqual(["Lady Gaga, Bruno Mars – Die With A Smile"]);
  });

  it("a confirmed match sticks after reimport", () => {
    const d1 = data();
    const fp = buildRadar(d1, "school", NOW).review.find((x) => x.title === "Beautiful Things")!.fingerprint;
    const corrections = [{ kind: "link" as const, fingerprint: fp, songKey: songKey("Benson Boone", "Beautiful Things"), at: NOW }];
    const reimported = data({ tracks: rowsToTracks(SAMPLE_LIBRARY, "csv", NOW, id).tracks }, { corrections });
    const b = row(buildRadar(reimported, "school", NOW), "Beautiful Things");
    expect(b).toMatchObject({ status: "better_edit", need: "clean_intro" });
    expect(b.owned[0].version).toBe("Clean Radio Edit");
  });

  it("chart and request imports read their columns", () => {
    const c = parseChartCsv("Source,Date,Territory,Rank,Artist,Title\nBillboard,12/5/2026,US,1,Tyla,Water\nBillboard,2026-12-05,US,x,Tyla,Water");
    expect(c.rows[0]).toMatchObject({ source: "Billboard", date: "2026-12-05", territory: "US", rank: 1, chart: "Top 40" });
    expect(c.problems).toHaveLength(1);
    const q = parseRequestCsv("Song,Artist,Date,Count,Event Type\nWater,Tyla,2026-12-01,4,School dance");
    expect(rowsToRequests(q.rows, "manual")[0]).toMatchObject({ count: 4, school: true });
  });

  it("an unplugged drive keeps the last scan, labeled with its date", () => {
    const s = driveStatus({ at: "2026-12-08T15:00:00Z", count: 1204, root: "CORE DCDJ" }, "missing");
    expect(s).toEqual({ state: "disconnected", label: "Drive not connected · showing last scan from Dec 8, 2026 (1,204 tracks)" });
    expect(driveStatus(null, "missing").state).toBe("never");
  });
});
