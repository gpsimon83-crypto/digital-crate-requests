/** CSV reading for DJ Drive Radar imports (library, chart snapshots, request counts). */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  // Comma files, or tab / semicolon files from Excel in other regions.
  const head = src.slice(0, 2000);
  const sep = head.includes(",") ? "," : head.includes("\t") ? "\t" : head.includes(";") ? ";" : ",";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

type Header<K extends string> = Record<K, RegExp>;

function mapHeader<K extends string>(header: string[], spec: Header<K>): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  header.forEach((h, i) => {
    const name = h.toLowerCase().replace(/[^a-z]/g, "");
    for (const k of Object.keys(spec) as K[]) if (out[k] === undefined && spec[k].test(name)) out[k] = i;
  });
  return out;
}

export interface CsvProblem {
  row: number;
  message: string;
}

const LIB: Header<"title" | "artist" | "version" | "bpm" | "path"> = {
  title: /^(title|song|track|name|songtitle|tracktitle)$/,
  artist: /^(artist|artists|performer|by)$/,
  version: /^(version|edit|mix|versiontype)$/,
  bpm: /^(bpm|tempo)$/,
  path: /^(path|file|filepath|location|filename)$/
};

export interface LibraryRow {
  title: string;
  artist: string;
  versionRaw: string | null;
  bpm: number | null;
  filePath: string | null;
}

/** Library CSV: title and artist required; version, BPM and file path optional. */
export function parseLibraryCsv(text: string): { rows: LibraryRow[]; problems: CsvProblem[]; columns: string[] } {
  const all = parseCsv(text);
  if (!all.length) return { rows: [], problems: [{ row: 0, message: "The file is empty." }], columns: [] };
  const col = mapHeader(all[0], LIB);
  if (col.title === undefined || col.artist === undefined) return { rows: [], problems: [{ row: 1, message: "Needs a header row with at least Title and Artist columns." }], columns: all[0] };
  const rows: LibraryRow[] = [];
  const problems: CsvProblem[] = [];
  all.slice(1).forEach((r, i) => {
    const title = r[col.title!] ?? "";
    const artist = r[col.artist!] ?? "";
    if (!title || !artist) {
      problems.push({ row: i + 2, message: "Missing title or artist; skipped." });
      return;
    }
    const bpmRaw = col.bpm !== undefined ? parseFloat(r[col.bpm] ?? "") : NaN;
    rows.push({
      title: title.slice(0, 300),
      artist: artist.slice(0, 300),
      versionRaw: col.version !== undefined && r[col.version] ? r[col.version].slice(0, 120) : null,
      bpm: Number.isFinite(bpmRaw) && bpmRaw >= 40 && bpmRaw <= 250 ? Math.round(bpmRaw * 10) / 10 : null,
      filePath: col.path !== undefined && r[col.path] ? r[col.path].slice(0, 1000) : null
    });
  });
  return { rows, problems, columns: all[0] };
}

const CHART: Header<"source" | "chart" | "date" | "territory" | "rank" | "artist" | "title"> = {
  source: /^(source|provider|publisher)$/,
  chart: /^(chart|chartname|list)$/,
  date: /^(date|chartdate|week|weekof)$/,
  territory: /^(territory|country|region|market)$/,
  rank: /^(rank|position|pos|thisweek|no|number)$/,
  artist: /^(artist|artists|performer)$/,
  title: /^(title|song|track)$/
};

export interface ChartRow {
  source: string;
  chart: string;
  date: string;
  territory: string;
  rank: number;
  artist: string;
  title: string;
}

/** Chart snapshot CSV: source, date, territory, rank, artist, title (chart name optional). One file can hold several dates or charts. */
export function parseChartCsv(text: string, defaults: Partial<ChartRow> = {}): { rows: ChartRow[]; problems: CsvProblem[] } {
  const all = parseCsv(text);
  if (!all.length) return { rows: [], problems: [{ row: 0, message: "The file is empty." }] };
  const col = mapHeader(all[0], CHART);
  const missing = (["rank", "artist", "title"] as const).filter((k) => col[k] === undefined);
  if (missing.length) return { rows: [], problems: [{ row: 1, message: `Needs columns: ${missing.join(", ")} (plus source, date and territory).` }] };
  const rows: ChartRow[] = [];
  const problems: CsvProblem[] = [];
  all.slice(1).forEach((r, i) => {
    const get = (k: keyof typeof CHART) => (col[k] !== undefined ? (r[col[k]!] ?? "").trim() : "");
    const rank = parseInt(get("rank"), 10);
    const date = normalizeDate(get("date") || defaults.date || "");
    const source = get("source") || defaults.source || "";
    const territory = (get("territory") || defaults.territory || "").toUpperCase();
    const artist = get("artist");
    const title = get("title");
    if (!Number.isFinite(rank) || rank < 1 || rank > 500) return void problems.push({ row: i + 2, message: "Rank isn't a number from 1 to 500; skipped." });
    if (!date) return void problems.push({ row: i + 2, message: "Date is missing or unreadable (use YYYY-MM-DD); skipped." });
    if (!source) return void problems.push({ row: i + 2, message: "Source is missing; skipped." });
    if (!artist || !title) return void problems.push({ row: i + 2, message: "Artist or title is missing; skipped." });
    rows.push({ source: source.slice(0, 80), chart: (get("chart") || defaults.chart || "Top 40").slice(0, 80), date, territory: territory || "US", rank, artist: artist.slice(0, 300), title: title.slice(0, 300) });
  });
  return { rows, problems };
}

export function normalizeDate(s: string): string {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t);
  if (us) {
    const y = us[3].length === 2 ? `20${us[3]}` : us[3];
    return `${y}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  }
  const d = new Date(t);
  return t && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
}

const REQ: Header<"title" | "artist" | "date" | "count" | "eventType"> = {
  title: /^(song|title|track|songtitle)$/,
  artist: /^(artist|artists)$/,
  date: /^(date|eventdate|day)$/,
  count: /^(count|requests|requestcount|total|times)$/,
  eventType: /^(eventtype|type|category|event)$/
};

export interface RequestRow {
  title: string;
  artist: string;
  date: string;
  count: number;
  eventType: string | null;
}

/** Aggregate request export: song, artist, date, request count (event type optional). No names or contact details are read. */
export function parseRequestCsv(text: string): { rows: RequestRow[]; problems: CsvProblem[] } {
  const all = parseCsv(text);
  if (!all.length) return { rows: [], problems: [{ row: 0, message: "The file is empty." }] };
  const col = mapHeader(all[0], REQ);
  const missing = (["title", "artist", "date", "count"] as const).filter((k) => col[k] === undefined);
  if (missing.length) return { rows: [], problems: [{ row: 1, message: `Needs columns: song, artist, date, count (missing: ${missing.join(", ")}).` }] };
  const rows: RequestRow[] = [];
  const problems: CsvProblem[] = [];
  all.slice(1).forEach((r, i) => {
    const count = parseInt(r[col.count!] ?? "", 10);
    const date = normalizeDate(r[col.date!] ?? "");
    const title = r[col.title!] ?? "";
    const artist = r[col.artist!] ?? "";
    if (!title || !artist || !date || !Number.isFinite(count) || count < 1) return void problems.push({ row: i + 2, message: "Needs song, artist, a date and a count of 1 or more; skipped." });
    rows.push({ title: title.slice(0, 300), artist: artist.slice(0, 300), date, count: Math.min(count, 10000), eventType: col.eventType !== undefined ? (r[col.eventType] || null) : null });
  });
  return { rows, problems };
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows.map((r) => r.map((c) => (c === null ? "" : /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
}
