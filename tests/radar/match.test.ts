import { describe, expect, it } from "vitest";
import { parseVersion, versionKey, versionLabel, satisfies } from "@/lib/radar/versions";
import { buildIndex, findSong, findDuplicates, songKey, titleCore, artistSet, type LibraryTrack } from "@/lib/radar/match";

const lib = (rows: [string, string, string | null, string?][]): LibraryTrack[] =>
  rows.map(([artist, title, versionRaw, filePath], i) => ({ id: `t${i}`, source: "csv", artist, title, versionRaw, bpm: null, filePath: filePath ?? null, importedAt: "2026-12-11" }));

describe("edit identity", () => {
  it.each([
    ["Clean Intro", "intro/clean", "Clean Intro"],
    ["(Clean)", "radio/clean", "Clean Radio Edit"],
    ["Dirty", "radio/explicit", "Explicit"],
    ["Explicit", "radio/explicit", "Explicit"],
    ["Extended Mix", "extended", "Extended Mix"],
    ["Dirty Intro", "intro/explicit", "Dirty Intro"],
    ["Quick Hit Intro - Clean", "intro/clean", "Clean Intro"],
    ["Instrumental", "instrumental", "Instrumental"],
    [null, "original", "Original / Main"]
  ])("%s → %s", (v, key, label) => {
    const p = parseVersion(v);
    expect(versionKey(p)).toBe(key);
    expect(versionLabel(p)).toBe(label);
  });

  it("reads versions from tag titles and pool file names, not from artist names", () => {
    expect(versionKey(parseVersion(null, "Rockabye", "Clean Bandit - Rockabye (Dirty).mp3"))).toBe("radio/explicit");
    expect(versionKey(parseVersion(null, "Espresso (Clean Intro)"))).toBe("intro/clean");
    expect(versionKey(parseVersion(null, "Sports Car", "Tate McRae - Sports Car - Clean Intro.mp3"))).toBe("intro/clean");
    const r = parseVersion(null, "Levitating (Dillon Francis Remix) [Clean]");
    expect(r).toMatchObject({ edit: "remix", clean: "clean", remixer: "Dillon Francis" });
  });

  it("an explicit copy, clean radio edit, clean intro, remix and extended are five different versions", () => {
    const keys = ["Explicit", "Clean", "Clean Intro", "Remix", "Extended"].map((v) => versionKey(parseVersion(v)));
    expect(new Set(keys).size).toBe(5);
  });

  it("a clean radio edit doesn't count as a clean intro, and vice versa", () => {
    expect(satisfies(parseVersion("Clean"), "clean_radio")).toBe(true);
    expect(satisfies(parseVersion("Clean"), "clean_intro")).toBe(false);
    expect(satisfies(parseVersion("Clean Intro"), "clean_radio")).toBe(false);
    expect(satisfies(parseVersion("Dirty"), "clean_radio")).toBe(false);
    expect(satisfies(parseVersion("Dirty Intro"), "intro")).toBe(true);
  });
});

describe("song identity", () => {
  it("ignores feat. credits, version notes and BPM tails", () => {
    expect(titleCore("Uptown Funk (feat. Bruno Mars) [Clean Intro] 115")).toBe("uptown funk");
    expect(songKey("Mark Ronson ft. Bruno Mars", "Uptown Funk")).toBe(songKey("Mark Ronson, Bruno Mars", "Uptown Funk (Dirty)"));
    expect(artistSet("Tyla & Travis Scott")).toEqual(["tyla", "travis scott"]);
  });

  it("finds every version of a song; uncertain when the title is close or the artist differs", () => {
    const idx = buildIndex(lib([
      ["Mark Ronson, Bruno Mars", "Uptown Funk", "Dirty"],
      ["Bruno Mars", "Uptown Funk (Clean Intro)", null],
      ["Some Cover Band", "Uptown Funk", null],
      ["Sabrina Carpenter", "Expresso", "Clean"],
      ["Sabrina Carpenter", "Please Please Please", null]
    ]));
    const uf = findSong(idx, "Mark Ronson ft. Bruno Mars", "Uptown Funk");
    expect(uf.filter((m) => m.confidence === "exact").map((m) => m.track.versionKey).sort()).toEqual(["intro/clean", "radio/explicit"]);
    expect(uf.find((m) => m.track.artist === "Some Cover Band")?.confidence).toBe("uncertain");
    const esp = findSong(idx, "Sabrina Carpenter", "Espresso");
    expect(esp).toHaveLength(1);
    expect(esp[0]).toMatchObject({ confidence: "uncertain" });
  });

  it("corrections win and survive a reimport", () => {
    const rows = lib([["Sabrina Carpenter", "Expresso", "Clean", "/Music/Pop/Expresso.mp3"]]);
    const first = buildIndex(rows);
    const fp = first.tracks[0].fingerprint;
    const key = songKey("Sabrina Carpenter", "Espresso");
    const corrections = [{ kind: "link" as const, fingerprint: fp, songKey: key, at: "x" }];
    // Reimport: new ids, same file.
    const again = buildIndex(rows.map((r) => ({ ...r, id: "new-id" })), corrections);
    expect(findSong(again, "Sabrina Carpenter", "Espresso")[0]).toMatchObject({ confidence: "exact" });
    const rejected = buildIndex(rows, [{ kind: "not_same", fingerprint: fp, songKey: key, at: "x" }]);
    expect(findSong(rejected, "Sabrina Carpenter", "Espresso")).toHaveLength(0);
    const fixed = buildIndex(rows, [{ kind: "version", fingerprint: fp, versionText: "Clean Intro", at: "x" }]);
    expect(fixed.tracks[0]).toMatchObject({ versionKey: "intro/clean", versionCorrected: true });
  });

  it("flags two copies of the same version as duplicates, never two different versions", () => {
    const idx = buildIndex(lib([
      ["Tate McRae", "Sports Car", "Clean Intro", "/a/Sports Car (Clean Intro).mp3"],
      ["Tate McRae", "Sports Car (Clean Intro)", null, "/b/Tate McRae - Sports Car (Clean Intro) 1.mp3"],
      ["Tate McRae", "Sports Car", "Dirty", "/a/Sports Car (Dirty).mp3"]
    ]));
    const d = findDuplicates(idx);
    expect(d).toHaveLength(1);
    expect(d[0].tracks).toHaveLength(2);
    const kept = buildIndex(idx.tracks, [{ kind: "not_duplicate", fingerprint: idx.tracks[0].fingerprint, other: idx.tracks[1].fingerprint, at: "x" }]);
    expect(findDuplicates(kept)).toHaveLength(0);
  });
});

describe("CSV plus a drive scan", () => {
  it("the same file listed in both counts once; a real second copy is still a duplicate", () => {
    const rows: LibraryTrack[] = [
      { id: "c1", source: "csv", artist: "Tate McRae", title: "Sports Car", versionRaw: "Clean Intro", bpm: null, filePath: "/Music/Tate McRae - Sports Car (Clean Intro).mp3", importedAt: "x" },
      { id: "c2", source: "csv", artist: "Tyla", title: "Water", versionRaw: "Dirty", bpm: null, filePath: null, importedAt: "x" },
      { id: "s1", source: "scan", artist: "Tate McRae", title: "Sports Car (Clean Intro)", versionRaw: null, bpm: null, filePath: "/CORE/Music/Tate McRae - Sports Car (Clean Intro).mp3", importedAt: "x" },
      { id: "s2", source: "scan", artist: "Tyla", title: "Water (Dirty)", versionRaw: null, bpm: null, filePath: "/CORE/Tyla - Water (Dirty).mp3", importedAt: "x" },
      { id: "s3", source: "scan", artist: "Tate McRae", title: "Sports Car (Clean Intro)", versionRaw: null, bpm: null, filePath: "/CORE/Downloads/Sports Car (Clean Intro) 1.mp3", importedAt: "x" }
    ];
    const idx = buildIndex(rows);
    expect(idx.tracks.map((t) => t.id).sort()).toEqual(["s1", "s2", "s3"]);
    expect(findDuplicates(idx)).toHaveLength(1);
  });
});

describe("corrections across a CSV and a drive scan", () => {
  it("a confirmed match from the CSV still applies to the scanned copy of the same file", () => {
    const csv: LibraryTrack = { id: "c", source: "csv", artist: "Benson Boone", title: "Beautifull Things", versionRaw: "Clean", bpm: null, filePath: "/Music/Pop/Benson Boone - Beautifull Things (Clean).mp3", importedAt: "x" };
    const scan: LibraryTrack = { id: "s", source: "scan", artist: "Benson Boone", title: "Beautifull Things (Clean)", versionRaw: null, bpm: null, filePath: "/CORE DCDJ/Music/Pop/Benson Boone - Beautifull Things (Clean).mp3", importedAt: "x" };
    const fp = buildIndex([csv]).tracks[0].fingerprint;
    expect(buildIndex([scan]).tracks[0].fingerprint).toBe(fp);
    const idx = buildIndex([csv, scan], [{ kind: "link", fingerprint: fp, songKey: songKey("Benson Boone", "Beautiful Things"), at: "x" }]);
    expect(findSong(idx, "Benson Boone", "Beautiful Things").map((m) => [m.track.id, m.confidence])).toEqual([["s", "exact"]]);
  });
});
