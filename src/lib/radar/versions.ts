/**
 * Edit identity for DJ Drive Radar. A song can exist on the drive as several
 * distinct versions (an explicit copy, a clean radio edit, a clean intro, a
 * remix, an extended mix). These are tracked separately from song identity:
 * owning the explicit copy doesn't mean you own the clean intro.
 */

export type Cleanliness = "clean" | "explicit" | "unknown";
export type EditType = "intro" | "radio" | "extended" | "remix" | "original" | "acapella" | "instrumental";

export interface Version {
  clean: Cleanliness;
  edit: EditType;
  /** "Dillon Francis" for "(Dillon Francis Remix)". */
  remixer: string | null;
}

/** What a DJ can ask for. "intro" = an intro edit, clean or explicit. */
export type WantedVersion = "clean_intro" | "clean_radio" | "dirty_intro" | "intro" | "extended" | "remix";

export const WANTED_LABEL: Record<WantedVersion, string> = {
  clean_intro: "Clean Intro",
  clean_radio: "Clean Radio Edit",
  dirty_intro: "Dirty Intro",
  intro: "Intro (clean or dirty)",
  extended: "Extended Mix",
  remix: "Remix"
};

/** Short words for a pool search box. */
export const WANTED_SEARCH: Record<WantedVersion, string> = {
  clean_intro: "Clean Intro",
  clean_radio: "Clean",
  dirty_intro: "Dirty Intro",
  intro: "Intro",
  extended: "Extended",
  remix: "Remix"
};

const CLEAN = /\b(clean|cln|radio clean|censored|kidz?\s*bop)\b/i;
const EXPLICIT = /\b(dirty|explicit|uncensored|xplicit|dirt|nsfw)\b/i;
const INTRO = /\b(intro|in\/out|intro\/outro|quick ?hit intro|hype intro|transition intro)\b/i;
const EXTENDED = /\b(extended|ext\.? mix|club mix|12"|12 inch|long version)\b/i;
const REMIX = /\b(remix|rmx|bootleg|flip|redrum|re-?edit|vip mix|mashup|blend)\b/i;
const ACAPELLA = /\b(acapella|a cappella|acappella|acap)\b/i;
const INSTRUMENTAL = /\b(instrumental|inst\.?)\b/i;
const RADIO = /\b(radio|radio edit|main|album version|single version|original mix|original version|edit)\b/i;

/** Every bracketed or dashed version note in a title or file name, e.g. "(Clean Intro)", "[Dirty]", "- Radio Edit". */
export function versionNotes(text: string): string[] {
  const notes: string[] = [];
  for (const m of text.matchAll(/[([{]([^)\]}]{1,80})[)\]}]/g)) notes.push(m[1]);
  const dash = / - ([^-]{2,60})$/.exec(text.replace(/\.[a-z0-9]{2,4}$/i, ""));
  if (dash) notes.push(dash[1]);
  return notes;
}

/**
 * Reads the version from any text that describes it: a CSV "version" column,
 * a tag title like "Espresso (Clean Intro)", or a pool file name like
 * "Tate McRae - Sports Car (Dirty) 102.mp3".
 */
export function parseVersion(versionText: string | null | undefined, ...names: (string | null | undefined)[]): Version {
  // The version column is read whole; titles and file names only through their
  // bracketed or dashed notes, so "Clean Bandit - Rockabye (Dirty)" stays explicit.
  const notes = names.filter((n): n is string => !!n).flatMap(versionNotes);
  const all = [versionText ?? "", ...notes].filter(Boolean).join(" | ");
  const hay = all;
  const clean: Cleanliness = CLEAN.test(hay) && !/\bnot clean\b/i.test(hay) ? "clean" : EXPLICIT.test(hay) ? "explicit" : "unknown";
  let remixer: string | null = null;
  let edit: EditType;
  if (ACAPELLA.test(hay)) edit = "acapella";
  else if (INSTRUMENTAL.test(hay)) edit = "instrumental";
  else if (REMIX.test(hay)) {
    edit = "remix";
    const m = /(?:^|[([|]\s*)([^)\]|(]+?)\s+(?:remix|rmx|bootleg|flip|vip mix|re-?edit)\b/i.exec([versionText ?? "", ...names.filter(Boolean)].join(" | "));
    remixer = m ? m[1].replace(/\b(clean|dirty|explicit|intro|extended)\b/gi, "").replace(/\s+/g, " ").trim() || null : null;
  } else if (INTRO.test(hay)) edit = "intro";
  else if (EXTENDED.test(hay)) edit = "extended";
  else if (RADIO.test(hay) || clean !== "unknown") edit = "radio";
  else edit = "original";
  return { clean, edit, remixer };
}

/** Stable key for a version, e.g. "intro/clean", "radio/explicit", "remix:dillon francis". */
export function versionKey(v: Version): string {
  if (v.edit === "remix") return `remix${v.remixer ? ":" + v.remixer.toLowerCase() : ""}${v.clean !== "unknown" ? "/" + v.clean : ""}`;
  return `${v.edit}${v.clean !== "unknown" ? "/" + v.clean : ""}`;
}

export function versionLabel(v: Version): string {
  const c = v.clean === "clean" ? "Clean " : v.clean === "explicit" ? (v.edit === "radio" || v.edit === "original" ? "" : "Dirty ") : "";
  switch (v.edit) {
    case "intro":
      return `${c}Intro`.trim();
    case "radio":
      return v.clean === "clean" ? "Clean Radio Edit" : v.clean === "explicit" ? "Explicit" : "Radio Edit";
    case "extended":
      return `${c}Extended Mix`.trim();
    case "remix":
      return `${c}${v.remixer ? v.remixer + " " : ""}Remix`.trim();
    case "acapella":
      return `${c}Acapella`.trim();
    case "instrumental":
      return "Instrumental";
    default:
      return v.clean === "explicit" ? "Explicit" : "Original / Main";
  }
}

/** Does an owned version give the DJ the version they asked for? Strict: a clean radio edit is not a clean intro. */
export function satisfies(have: Version, want: WantedVersion): boolean {
  switch (want) {
    case "clean_intro":
      return have.clean === "clean" && have.edit === "intro";
    case "clean_radio":
      return have.clean === "clean" && have.edit === "radio";
    case "dirty_intro":
      return have.clean === "explicit" && have.edit === "intro";
    case "intro":
      return have.edit === "intro";
    case "extended":
      return have.edit === "extended";
    case "remix":
      return have.edit === "remix";
  }
}

/** The version a found file is, as a wanted-version name (for the pool panel and queue). */
export function wantedFromVersion(v: Version): WantedVersion | null {
  if (v.edit === "intro") return v.clean === "clean" ? "clean_intro" : v.clean === "explicit" ? "dirty_intro" : "intro";
  if (v.edit === "radio" && v.clean === "clean") return "clean_radio";
  if (v.edit === "extended") return "extended";
  if (v.edit === "remix") return "remix";
  return null;
}

export const VIEWS = {
  school: {
    label: "School Clean",
    /** In priority order: a clean intro first, then a clean radio edit. */
    wants: ["clean_intro", "clean_radio"] as WantedVersion[],
    /** Owning this means nothing better is needed. */
    done: ["clean_intro"] as WantedVersion[],
    alsoLookFor: [] as WantedVersion[]
  },
  bar: {
    label: "Bar / Open Format",
    wants: ["intro", "extended"] as WantedVersion[],
    done: ["intro", "extended"] as WantedVersion[],
    alsoLookFor: ["remix"] as WantedVersion[]
  }
} as const;
export type ViewId = keyof typeof VIEWS;
