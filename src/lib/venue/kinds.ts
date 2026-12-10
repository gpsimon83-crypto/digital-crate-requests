/**
 * Kinds of venue (migration 0073_venue_types_schools.sql), and the School
 * portal's music rules and colors. Shared by the server and the browser.
 */
export type VenueType = "bar" | "school" | "event_venue" | "other";

export const VENUE_TYPES: { id: VenueType; label: string; hint: string }[] = [
  { id: "bar", label: "Bar / Nightclub / Lounge", hint: "Bar portal: recurring nights, lineup, drink specials, holidays" },
  { id: "school", label: "School", hint: "School portal: dances, contracts & payments, music rules, student requests" },
  { id: "event_venue", label: "Wedding & event venue", hint: "Banquet halls, hotels, barns" },
  { id: "other", label: "Corporate / Church / Other", hint: "Offices, churches, community centers, homes" }
];

export function venueTypeOf(v: unknown): VenueType {
  return v === "bar" || v === "school" || v === "event_venue" || v === "other" ? v : "event_venue";
}

/** A first guess from the name, for venues added without choosing a type. */
export function guessVenueType(name: string): VenueType {
  if (/(high school|middle school|elementary|academy|college|university|\bschool\b|\bhs\b|\bprep\b)/i.test(name)) return "school";
  if (/(\bbar\b|pub|tavern|lounge|night ?club|saloon|brewery|taproom|grill)/i.test(name)) return "bar";
  if (/(church|chapel|temple|synagogue|mosque|office|corporate|community center)/i.test(name)) return "other";
  return "event_venue";
}

export function venueTypeLabel(v: unknown): string {
  return VENUE_TYPES.find((t) => t.id === venueTypeOf(v))!.label;
}

/** A school's rules for the music at its dances. */
export interface MusicRules {
  /** Clean versions only: explicit tracks can't be requested. */
  cleanOnly: boolean;
  /** Artists students can't request (matched without regard to capitals). */
  blockedArtists: string[];
  /** Songs students can't request, "Title" or "Title - Artist". */
  blockedSongs: string[];
  /** Anything else for the DJ (e.g. "No line dances that require partner contact"). */
  note: string;
}

export const DEFAULT_MUSIC_RULES: MusicRules = { cleanOnly: true, blockedArtists: [], blockedSongs: [], note: "" };

const list = (v: unknown, max: number) =>
  Array.isArray(v)
    ? [...new Set(v.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 120)).filter(Boolean))].slice(0, max)
    : [];

export function normalizeMusicRules(v: unknown): MusicRules {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    cleanOnly: typeof r.cleanOnly === "boolean" ? r.cleanOnly : DEFAULT_MUSIC_RULES.cleanOnly,
    blockedArtists: list(r.blockedArtists, 200),
    blockedSongs: list(r.blockedSongs, 300),
    note: typeof r.note === "string" ? r.note.trim().slice(0, 600) : ""
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Why a song can't be requested at this school's dance, or null when it's fine. */
export function musicRuleProblem(rules: MusicRules, song: { title: string; artist?: string | null; explicit?: boolean | null }): string | null {
  const title = norm(song.title);
  // Each credited artist: "A feat. B", "A, B & C", "A x B".
  const credited = (song.artist ?? "")
    .split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\band\b|\bwith\b)\s*/i)
    .map(norm)
    .filter(Boolean);
  const byArtist = (name: string) => {
    const n = norm(name);
    return !!n && (credited.includes(n) || norm(song.artist ?? "") === n);
  };
  if (rules.cleanOnly && song.explicit) return "This dance is clean versions only. Pick the clean version of this song (it won't have the E label).";
  if (rules.blockedArtists.some(byArtist)) return "Songs by this artist aren't allowed at this dance.";
  for (const s of rules.blockedSongs) {
    const [t, a] = s.split(/\s+[-–—]\s+/);
    if (norm(t ?? "") && title === norm(t ?? "") && (!a || byArtist(a))) return "This song isn't allowed at this dance.";
  }
  return null;
}

/** A school's colors, used to theme its portal. */
export interface BrandColors {
  primary: string;
  accent: string;
}

export const DEFAULT_SCHOOL_COLORS: BrandColors = { primary: "#2E2580", accent: "#F7C6A6" };

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeColors(v: unknown): BrandColors {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    primary: typeof r.primary === "string" && HEX.test(r.primary) ? r.primary : DEFAULT_SCHOOL_COLORS.primary,
    accent: typeof r.accent === "string" && HEX.test(r.accent) ? r.accent : DEFAULT_SCHOOL_COLORS.accent
  };
}

/** Readable text color (black or white) on a background color. */
export function textOn(hex: string): "#111111" | "#ffffff" {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#111111" : "#ffffff";
}

/** The dances a school books with us. */
export const SCHOOL_DANCE_TYPES = ["Homecoming", "Prom", "Winter Formal", "Sadie Hawkins", "Back to School Dance", "Spring Fling", "Graduation Party", "Pep Rally", "Other school event"];
