/**
 * The client's side of the booking, for the portal's progress strip:
 * Package → Contract → Payment → Planning → Event day, worked out from the
 * event's own records, with the one thing to do next and where it's done.
 * Safe to import in client code.
 */

export type JourneyKey = "package" | "contract" | "payment" | "planning" | "event";
export type JourneyState = "done" | "current" | "todo";

/** The portal's tabs. Old tab names (from emails and older links) still land on the right one. */
export type PortalTab = "overview" | "planner" | "music" | "billing" | "forms" | "files";
const ALIASES: Record<string, PortalTab> = {
  overview: "overview",
  planner: "planner",
  music: "music",
  songs: "music",
  billing: "billing",
  contracts: "billing",
  payments: "billing",
  services: "billing",
  forms: "forms",
  files: "files",
  documents: "files",
  conversations: "files",
  messages: "files"
};
export function portalTab(raw: string | null | undefined, school: boolean): PortalTab {
  const t = ALIASES[(raw ?? "").toLowerCase()] ?? "overview";
  if (school && t === "forms") return "files";
  if (!school && t === "planner") return "music";
  return t;
}

export interface JourneyInput {
  status: string | null;
  school: boolean;
  packageChosen: boolean;
  quoted: boolean;
  contractStatus: string | null;
  totalDueCents: number;
  paidCents: number;
  balanceCents: number;
  /** School staff not allowed to sign and pay. */
  cannotSignPay?: boolean;
  startsAt: string | null;
  now?: Date;
}

export interface JourneyAction {
  label: string;
  tab?: PortalTab;
  /** A page outside the tabs (Build Your Package). */
  path?: "package" | "plan";
}

/** What holds the date: a package, a signed contract and the deposit. */
export interface DateLock {
  locked: boolean;
  items: { key: "package" | "contract" | "deposit"; label: string; detail: string; done: boolean; action: JourneyAction | null }[];
}

export interface Journey {
  lock: DateLock;
  steps: { key: JourneyKey; label: string; state: JourneyState }[];
  current: JourneyKey;
  title: string;
  now: string;
  next: string | null;
  action: JourneyAction | null;
}

const BOOKED = ["confirmed", "live", "ended"];

export function clientJourney(i: JourneyInput): Journey {
  const booked = BOOKED.includes(i.status ?? "");
  const ended = i.status === "ended" || (!!i.startsAt && Date.parse(i.startsAt) + 12 * 3600_000 < (i.now ?? new Date()).getTime() && booked);
  const signed = i.contractStatus === "signed";
  const sent = i.contractStatus === "sent";
  const paidUp = i.totalDueCents > 0 && i.balanceCents <= 0;

  // Each step is ticked only by a real record: a package or quote, a signed
  // contract, money received. A project marked Confirmed in the office with no
  // price, contract or payment still shows the client what's left to do.
  // (Once the event is over, the steps are history and all show done.)
  const done: Record<JourneyKey, boolean> = {
    package: ended || i.packageChosen || i.quoted || sent || signed,
    contract: ended || signed,
    payment: ended || paidUp || (signed && i.quoted && i.totalDueCents === 0),
    planning: ended,
    event: ended
  };
  const order: JourneyKey[] = ["package", "contract", "payment", "planning", "event"];
  const labels: Record<JourneyKey, string> = { package: i.packageChosen || !(i.quoted || sent || signed) ? "Package" : "Quote", contract: "Contract", payment: "Payment", planning: "Planning", event: "Event day" };
  // A deposit paid with a balance still due doesn't hold up planning: payment stays open alongside it.
  let current = order.find((k) => !done[k]) ?? "event";
  if (current === "payment" && i.paidCents > 0 && signed) current = "planning";
  // Deposit in, balance later: the payment step shows as done ("Deposit paid") so planning can be current.
  const depositOnly = !done.payment && current === "planning";
  const steps = order.map((key) => ({
    key,
    label: key === "payment" && depositOnly ? "Deposit paid" : labels[key],
    state: (done[key] || (key === "payment" && depositOnly) ? "done" : key === current ? "current" : "todo") as JourneyState
  }));

  const deposit = i.paidCents > 0 || paidUp;
  const lock: DateLock = {
    locked: ended || (signed && (deposit || done.payment)),
    items: [
      // Ticked by the office's own quote or agreement too: say so, rather than claim the client chose one.
      done.package && !i.packageChosen && !ended
        ? { key: "package", label: "Your price is set", detail: "Digital Crate DJs prepared your quote", done: true, action: null }
        : { key: "package", label: done.package ? "Package chosen" : "Choose your package", detail: done.package ? "Your package and price" : "Compare packages and see your price", done: done.package, action: done.package ? null : { label: "Choose", path: "plan" } },
      { key: "contract", label: "Sign your agreement", detail: "Review and sign online in minutes", done: done.contract, action: sent && !i.cannotSignPay ? { label: "Sign", tab: "billing" } : null },
      { key: "deposit", label: "Secure your date", detail: "Your deposit makes the date yours", done: deposit || done.payment, action: !deposit && i.totalDueCents > 0 && !i.cannotSignPay ? { label: "Pay", tab: "billing" } : null }
    ]
  };

  const planTab: PortalTab = i.school ? "planner" : "music";
  const j = (x: Omit<Journey, "lock">): Journey => ({ ...x, lock });
  switch (current) {
    case "package":
      return j({
        steps,
        current,
        title: "Choose your package",
        now: i.packageChosen ? "We have your package request. Review it and see your price any time." : "Compare our packages side by side and see your price in minutes.",
        next: "Then sign your agreement and secure your date with a deposit.",
        action: { label: "Choose your package", path: "plan" }
      });
    case "contract":
      return sent
        ? j({
            steps,
            current,
            title: "Sign your agreement",
            now: i.cannotSignPay ? "Your agreement is ready. A staff member allowed to sign and pay needs to sign it." : "Your agreement is ready. Review it and sign online in a couple of minutes.",
            next: "Then secure your date with your deposit.",
            action: i.cannotSignPay ? null : { label: "Review & sign", tab: "billing" }
          })
        : j({
            steps,
            current,
            title: "Your agreement is on the way",
            now: "We're confirming your date and preparing your agreement.",
            next: "You'll get an email as soon as it's ready to sign.",
            action: { label: "Message us", tab: "files" }
          });
    case "payment":
      return j({
        steps,
        current,
        title: i.paidCents > 0 ? "Pay your balance" : "Secure your date",
        now: i.cannotSignPay ? "Payments are made by staff allowed to sign and pay." : i.paidCents > 0 ? `${money(i.balanceCents)} balance due.` : "Your deposit reserves your date. Pay securely online.",
        next: i.paidCents > 0 ? "Then your DJ reviews the plan with you before the day." : "Then the fun part: planning your music and timeline.",
        action: i.cannotSignPay ? null : { label: i.paidCents > 0 ? "Pay balance" : "Secure my date", tab: "billing" }
      });
    case "planning":
      return j({
        steps,
        current,
        title: "Let's plan your event",
        now: i.school ? "Your date is secured. Start with the music and clean-edit rules, then the timeline and load-in." : "Your date is secured. Start with your music, then the day's timeline.",
        next: i.balanceCents > 0 ? `${money(i.balanceCents)} balance still due before the event.` : "Your DJ reviews everything before the day.",
        action: { label: "Start planning", tab: planTab }
      });
    default:
      return j({
        steps,
        current,
        title: ended ? "Thanks for dancing with us" : "It's event day",
        now: ended ? "We hope it was a great night." : "Your DJ has everything they need.",
        next: null,
        action: { label: "Message your DJ", tab: "files" }
      });
  }
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
