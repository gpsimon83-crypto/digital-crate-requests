/**
 * "Plan your event": the planning steps that open once the date is secured
 * (agreement signed and deposit in), in the order a DJ needs them. Shown in
 * the same section as the client's next step, so there's one place to look.
 * Safe to import in client code.
 */

export interface PlanItem {
  key: "details" | "music" | "first_dance" | "student_requests" | "timeline" | "venue" | "meeting" | "final_review";
  label: string;
  detail: string;
  done: boolean;
  /** Open to the client now (date secured, and not waiting on something else). */
  available: boolean;
  /** Why it isn't open yet, when it isn't. */
  lockedNote: string;
  href: string;
}

export function planningItems(i: {
  eventId: string;
  school: boolean;
  wedding: boolean;
  secured: boolean;
  qr?: boolean;
  startsAt?: string | null;
  now?: number;
  done?: Partial<Record<PlanItem["key"], boolean>>;
}): PlanItem[] {
  const base = `/portal/events/${i.eventId}`;
  const d = i.done ?? {};
  const lockedNote = "Opens once your date is secured";
  const daysOut = i.startsAt ? (Date.parse(i.startsAt) - (i.now ?? Date.now())) / 86400_000 : Infinity;
  const item = (key: PlanItem["key"], label: string, detail: string, href: string, extra: Partial<PlanItem> = {}): PlanItem => ({ key, label, detail, href, done: !!d[key], available: i.secured, lockedNote, ...extra });
  const list: PlanItem[] = [];
  if (i.wedding) list.push(item("details", "Tell us about your day", "Your style, must-haves and the people who matter", `/portal/questionnaire/${i.eventId}`));
  list.push(item("music", i.school ? "Music and clean-edit rules" : "Your music", i.school ? "How clean, must-plays and songs to skip" : "Must-play songs and anything to skip", `${base}?tab=music`));
  if (i.wedding) list.push(item("first_dance", "First dance and special songs", "The songs for your big moments", `${base}?tab=music`));
  if (i.school && i.qr) list.push(item("student_requests", "Student song requests", "Share the QR code so students can request songs", `${base}?tab=music#live-requests`));
  list.push(item("timeline", "Your timeline", i.school ? "Doors, crowning, last song and lights up" : "The order of the day, with times", `${base}?tab=${i.school ? "planner" : "music"}`));
  list.push(item("venue", "Venue details", "Load-in, room and day-of contacts", `${base}?tab=${i.school ? "planner" : "music"}${i.school ? "" : "#music-logistics"}`));
  list.push(item("meeting", "Planning meeting", "Walk through the plan with us", `${base}/plan?call=1`));
  list.push(item("final_review", "Final review", "Your DJ confirms every detail with you", `${base}?tab=files`, { available: i.secured && daysOut <= 21, lockedNote: i.secured ? "Opens three weeks before your event" : lockedNote }));
  return list;
}
