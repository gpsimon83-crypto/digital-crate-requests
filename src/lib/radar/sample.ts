/**
 * Labeled test data for DJ Drive Radar ("Test Fixture"). Song names are
 * real so matching behaves like it will on a real drive, but the chart
 * positions, requests and pool results are made up for testing. Every
 * fixture source says so in its name.
 */

import type { LibraryRow, ChartRow, RequestRow } from "./csv";
import type { PoolCheck } from "./state";
import { songKey } from "./match";

export const SAMPLE_SOURCE = "Sample Chart (Test Fixture)";
export const SAMPLE_SOURCE_2 = "Sample Radio Chart (Test Fixture)";

const day = 86_400_000;
const iso = (now: string, daysAgo: number) => new Date(Date.parse(now) - daysAgo * day).toISOString().slice(0, 10);

/** Your library (the CSV way in). */
export const SAMPLE_LIBRARY: LibraryRow[] = [
  // Own the explicit copy only: needs a clean edit.
  { artist: "Sabrina Carpenter", title: "Espresso", versionRaw: "Explicit", bpm: 104, filePath: "/Music/Pop/Sabrina Carpenter - Espresso (Explicit).mp3" },
  // Own a clean radio edit: School Clean still wants the clean intro.
  { artist: "Chappell Roan", title: "Pink Pony Club", versionRaw: "Clean", bpm: 116, filePath: "/Music/Pop/Chappell Roan - Pink Pony Club (Clean).mp3" },
  // Fully covered for both views.
  { artist: "Mark Ronson ft. Bruno Mars", title: "Uptown Funk", versionRaw: "Clean Intro", bpm: 115, filePath: "/Music/Party/Mark Ronson - Uptown Funk (Clean Intro).mp3" },
  { artist: "Mark Ronson, Bruno Mars", title: "Uptown Funk (feat. Bruno Mars)", versionRaw: "Dirty", bpm: 115, filePath: "/Music/Party/Mark Ronson - Uptown Funk (Dirty).mp3" },
  // A duplicate: the same clean intro twice.
  { artist: "Lady Gaga, Bruno Mars", title: "Die With A Smile", versionRaw: "Clean Intro", bpm: 158, filePath: "/Music/Pop/Lady Gaga - Die With A Smile (Clean Intro).mp3" },
  { artist: "Lady Gaga & Bruno Mars", title: "Die With A Smile (Clean Intro)", versionRaw: null, bpm: 158, filePath: "/Downloads/Die With A Smile (Clean Intro) (1).mp3" },
  // An uncertain match: a typo in the title.
  { artist: "Benson Boone", title: "Beautifull Things", versionRaw: "Clean", bpm: 105, filePath: "/Music/Pop/Benson Boone - Beautifull Things (Clean).mp3" },
  // Bar copy only (dirty intro): School Clean still needs a clean edit.
  { artist: "Kendrick Lamar & SZA", title: "luther", versionRaw: "Dirty Intro", bpm: 138, filePath: "/Music/HipHop/Kendrick Lamar - luther (Dirty Intro).mp3" },
  { artist: "Earth, Wind & Fire", title: "September", versionRaw: "Clean Intro", bpm: 126, filePath: "/Music/Classics/Earth Wind & Fire - September (Clean Intro).mp3" }
];

/** Three weekly snapshots of a US Top 40 plus one other source (all made up). */
export function sampleCharts(now: string): ChartRow[] {
  const weeks: [number, [number, string, string][]][] = [
    [14, [[1, "Lady Gaga & Bruno Mars", "Die With A Smile"], [2, "Mark Ronson ft. Bruno Mars", "Uptown Funk"], [5, "Sabrina Carpenter", "Espresso"], [9, "Tate McRae", "Sports Car"], [18, "Chappell Roan", "Pink Pony Club"], [33, "Kendrick Lamar & SZA", "luther"], [52, "Doechii", "Anxiety"], [78, "Alex Warren", "Ordinary"], [64, "Benson Boone", "Beautiful Things"]]],
    [7, [[1, "Lady Gaga & Bruno Mars", "Die With A Smile"], [3, "Mark Ronson ft. Bruno Mars", "Uptown Funk"], [4, "Sabrina Carpenter", "Espresso"], [6, "Tate McRae", "Sports Car"], [15, "Chappell Roan", "Pink Pony Club"], [29, "Kendrick Lamar & SZA", "luther"], [46, "Doechii", "Anxiety"], [61, "Alex Warren", "Ordinary"], [66, "Benson Boone", "Beautiful Things"]]],
    [0, [[1, "Lady Gaga & Bruno Mars", "Die With A Smile"], [2, "Tate McRae", "Sports Car"], [4, "Mark Ronson ft. Bruno Mars", "Uptown Funk"], [5, "Sabrina Carpenter", "Espresso"], [12, "Chappell Roan", "Pink Pony Club"], [26, "Kendrick Lamar & SZA", "luther"], [33, "Doechii", "Anxiety"], [38, "Gracie Abrams", "That's So True"], [47, "Alex Warren", "Ordinary"], [68, "Benson Boone", "Beautiful Things"]]]
  ];
  const rows: ChartRow[] = [];
  for (const [ago, list] of weeks) for (const [rank, artist, title] of list) rows.push({ source: SAMPLE_SOURCE, chart: "Top 40", date: iso(now, ago), territory: "US", rank, artist, title });
  // A second source this week: Ordinary shows up there too.
  for (const [rank, artist, title] of [[9, "Alex Warren", "Ordinary"], [14, "Tate McRae", "Sports Car"], [21, "Doechii", "Anxiety"]] as [number, string, string][]) rows.push({ source: SAMPLE_SOURCE_2, chart: "Top 40", date: iso(now, 1), territory: "US", rank, artist, title });
  return rows;
}

/** Requests at DCDJs events (counts only, no student details). Beautiful Things: low nationally, big at school dances. */
export function sampleRequests(now: string): RequestRow[] {
  return [
    { title: "Beautiful Things", artist: "Benson Boone", date: iso(now, 40), count: 1, eventType: "school" },
    { title: "Beautiful Things", artist: "Benson Boone", date: iso(now, 20), count: 4, eventType: "school" },
    { title: "Beautiful Things", artist: "Benson Boone", date: iso(now, 12), count: 6, eventType: "school" },
    { title: "Beautiful Things", artist: "Benson Boone", date: iso(now, 5), count: 9, eventType: "school" },
    { title: "Espresso", artist: "Sabrina Carpenter", date: iso(now, 12), count: 3, eventType: "school" },
    { title: "Pink Pony Club", artist: "Chappell Roan", date: iso(now, 5), count: 2, eventType: "wedding" }
  ];
}

/** Pool results (made up): one verified at Heavy Hits, one at ZIPDJ, one neither pool has in the version needed. */
export function samplePoolChecks(now: string): Omit<PoolCheck, "id">[] {
  const at = new Date(Date.parse(now) - 3600_000).toISOString();
  return [
    { songKey: songKey("Tate McRae", "Sports Car"), pool: "heavyhits", wanted: "clean_intro", status: "verified", foundVersion: "Clean Intro", url: "https://www.heavyhits.com/", checkedAt: at, method: "fixture", searched: "Tate McRae Sports Car Clean Intro" },
    { songKey: songKey("Sabrina Carpenter", "Espresso"), pool: "zipdj", wanted: "clean_intro", status: "verified", foundVersion: "Clean Intro", url: "https://www.zipdj.com/", checkedAt: at, method: "fixture", searched: "Sabrina Carpenter Espresso Clean Intro" },
    { songKey: songKey("Doechii", "Anxiety"), pool: "heavyhits", wanted: "clean_intro", status: "none", foundVersion: null, url: null, checkedAt: at, method: "fixture", searched: "Doechii Anxiety Clean Intro" },
    { songKey: songKey("Doechii", "Anxiety"), pool: "zipdj", wanted: "clean_intro", status: "alternate", foundVersion: "Dirty Intro", url: "https://www.zipdj.com/", checkedAt: at, method: "fixture", searched: "Doechii Anxiety Clean Intro" }
  ];
}
