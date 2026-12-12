/**
 * School events (the High School Events Portal), built on the existing event
 * record. Shared by the server and the browser.
 *
 *  - A school event is one at a School venue (venues.venue_type, migration
 *    0073) or one whose category is a school dance.
 *  - The package a school asks for is events.package_id + package_snapshot
 *    (the same record website inquiries use), frozen as shown when asked.
 *  - What a package unlocks is copied onto the event (events.entitlements),
 *    so renaming the package later doesn't change an event's rights.
 *  - School music planning reuses must_play / do_not_play / day_timeline /
 *    venue_load_in_notes / vendor_contacts, plus events.school_music for
 *    clean-edit preferences and announcements & music cues (migration 0074).
 */

export type CleanEdits = "clean_only" | "radio_edits" | "dj_judgement";

export const CLEAN_EDIT_OPTIONS: { id: CleanEdits; label: string; hint: string }[] = [
  { id: "clean_only", label: "Clean versions only", hint: "Only clean edits are played. Explicit songs aren't played at all." },
  { id: "radio_edits", label: "Radio edits are fine", hint: "Radio edits that mute or cut language are fine." },
  { id: "dj_judgement", label: "DJ's judgement", hint: "Your DJ chooses versions that suit a school crowd." }
];

export interface MusicCue {
  time: string;
  label: string;
  note?: string;
}

export interface SchoolMusic {
  cleanEdits: CleanEdits;
  cleanNotes: string;
  /** Announcements and scheduled music cues: crowning, last song, slow dance… */
  cues: MusicCue[];
}

export const DEFAULT_SCHOOL_MUSIC: SchoolMusic = { cleanEdits: "clean_only", cleanNotes: "", cues: [] };

const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function normalizeSchoolMusic(v: unknown): SchoolMusic {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const ce = r.cleanEdits;
  return {
    cleanEdits: ce === "clean_only" || ce === "radio_edits" || ce === "dj_judgement" ? ce : DEFAULT_SCHOOL_MUSIC.cleanEdits,
    cleanNotes: s(r.cleanNotes, 600),
    cues: Array.isArray(r.cues)
      ? r.cues
          .map((c) => (c && typeof c === "object" ? (c as Record<string, unknown>) : {}))
          .map((c) => ({ time: s(c.time, 20), label: s(c.label, 160), note: s(c.note, 400) || undefined }))
          .filter((c) => c.label)
          .slice(0, 40)
      : []
  };
}

/** A song list as typed ("Title - Artist"), cleaned up. */
export function normalizeSongList(v: unknown, max = 200): string[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 200)).filter(Boolean))].slice(0, max) : [];
}

/** Timeline rows a school usually needs; used to start an empty Event Planner. */
export const SCHOOL_TIMELINE_STARTERS = ["DJ load-in", "Doors open", "Dancing starts", "Crowning / awards", "Last song", "Lights up"];

export interface Entitlements {
  live_requests?: boolean;
}

export function normalizeEntitlements(v: unknown): Entitlements {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { live_requests: r.live_requests === true };
}

export const BOOKED = ["confirmed", "live", "ended"];

/** Live QR requests: a booked school event whose package includes them. */
export function liveRequestsEligible(ev: { status: string | null; entitlements?: unknown }): boolean {
  return BOOKED.includes(ev.status ?? "") && normalizeEntitlements(ev.entitlements).live_requests === true;
}

export type StepState = "done" | "current" | "todo";

/**
 * Choose package → Review quote → Confirm booking, from the CRM's own records:
 * a requested package, a price or contract from DCDJs, and the booking status.
 */
export function bookingProgress(ev: { status: string | null; package_id?: string | null; package_snapshot?: unknown; quoted_amount?: number | null; final_amount?: number | null; contract_status?: string | null }) {
  const chosen = !!ev.package_id || !!ev.package_snapshot;
  const quoted = ev.final_amount != null || ev.quoted_amount != null || ["sent", "signed"].includes(ev.contract_status ?? "");
  const booked = BOOKED.includes(ev.status ?? "");
  const steps: { key: "choose" | "quote" | "confirm"; label: string; state: StepState }[] = [
    // Ticked by real records only: the status alone (a dance marked Confirmed with no price or contract) doesn't count.
    { key: "choose", label: "Choose package", state: chosen || quoted ? "done" : "current" },
    { key: "quote", label: "Review quote", state: quoted && ev.contract_status === "signed" ? "done" : chosen || quoted ? "current" : "todo" },
    { key: "confirm", label: "Confirm booking", state: booked && ev.contract_status === "signed" ? "done" : quoted ? "current" : "todo" }
  ];
  if (steps[1].state === "done" && steps[2].state === "todo") steps[2].state = "current";
  return steps;
}

/** The single most useful next thing for school staff on this event. */
export function nextAction(ev: { status: string | null; package_id?: string | null; package_snapshot?: unknown; contract_status?: string | null; balanceCents?: number; startsAt?: string | null; quoted?: boolean }): { key: "package" | "wait_quote" | "sign" | "pay" | "plan" | "done"; label: string; tab: "billing" | "planner" | "music" | "overview" } {
  // Goes by real records (package or quote, signed contract, balance), never by
  // the project's status alone: a dance marked Confirmed with no price still
  // asks the school to choose a package.
  if (ev.status === "ended") return { key: "done", label: "This dance is over. Thanks for dancing with us!", tab: "overview" };
  if (!ev.package_id && !ev.package_snapshot && !ev.quoted && ev.contract_status !== "sent" && ev.contract_status !== "signed") return { key: "package", label: "Choose a package", tab: "billing" };
  if (ev.contract_status === "sent") return { key: "sign", label: "Sign your contract", tab: "billing" };
  if (ev.contract_status !== "signed") return { key: "wait_quote", label: "DCDJs is reviewing your request", tab: "billing" };
  if ((ev.balanceCents ?? 0) > 0) return { key: "pay", label: "Pay the balance", tab: "billing" };
  return { key: "plan", label: "Plan the music and timeline", tab: "music" };
}
