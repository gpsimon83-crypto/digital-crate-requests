/**
 * One set of tab names for a project, used by the client's portal, the office
 * project page and the DJ's project page, so everyone can say "it's under
 * Contract & Payments" and mean the same place. Same keys in the URL too
 * (?tab=billing), so a link can be opened on any side.
 */

export const SHARED_PROJECT_TABS = [
  { key: "overview", label: "Overview" },
  { key: "music", label: "Music & Planning" },
  { key: "billing", label: "Contract & Payments" },
  { key: "forms", label: "Forms" },
  { key: "files", label: "Messages & Files" }
] as const;

/** Office-only tabs, after the shared ones. Clients never see these. */
export const OFFICE_PROJECT_TABS = [
  { key: "tasks", label: "Tasks" },
  { key: "notes", label: "Office notes" }
] as const;

export type SharedProjectTab = (typeof SHARED_PROJECT_TABS)[number]["key"];
export type OfficeProjectTab = (typeof OFFICE_PROJECT_TABS)[number]["key"];
export type ProjectTab = SharedProjectTab | OfficeProjectTab;

export const PROJECT_TAB_KEYS: readonly ProjectTab[] = [...SHARED_PROJECT_TABS, ...OFFICE_PROJECT_TABS].map((t) => t.key);

/** Office tab names from before the tabs matched the client's (old links, bookmarks, emails). */
const LEGACY: Record<string, ProjectTab> = {
  Details: "overview",
  Activity: "files",
  Files: "files",
  Agreement: "billing",
  Financials: "billing",
  Tasks: "tasks",
  Notes: "notes",
  // Old client tab names
  contracts: "billing",
  payments: "billing",
  messages: "files",
  planning: "music",
  questionnaire: "forms"
};

/**
 * The tab to show for a ?tab= value. Wedding Basics used to live under Files,
 * so an old Files#wedding-basics link opens Music & Planning.
 */
export function projectTabFor(raw: string | null | undefined, hash = ""): ProjectTab | null {
  if (!raw) return null;
  if ((PROJECT_TAB_KEYS as readonly string[]).includes(raw)) return raw as ProjectTab;
  if (raw === "Files" && /wedding-basics|wb-/.test(hash)) return "music";
  return LEGACY[raw] ?? null;
}

export function projectTabLabel(key: ProjectTab): string {
  return [...SHARED_PROJECT_TABS, ...OFFICE_PROJECT_TABS].find((t) => t.key === key)?.label ?? key;
}
