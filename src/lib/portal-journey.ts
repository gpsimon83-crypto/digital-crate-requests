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
  items: { key: "package" | "contract" | "deposit"; label: string; done: boolean; action: JourneyAction | null }[];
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
  const labels: Record<JourneyKey, string> = { package: "Package", contract: "Contract", payment: "Payment", planning: "Planning", event: "Event day" };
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
      { key: "package", label: "Choose your package", done: done.package, action: done.package ? null : i.school ? { label: "Choose", path: "plan" } : { label: "Choose", path: "package" } },
      { key: "contract", label: "Sign the contract", done: done.contract, action: sent && !i.cannotSignPay ? { label: "Sign", tab: "billing" } : null },
      { key: "deposit", label: "Pay the deposit", done: deposit || done.payment, action: !deposit && i.totalDueCents > 0 && !i.cannotSignPay ? { label: "Pay", tab: "billing" } : null }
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
        now: i.packageChosen ? "We have your request." : "Pick the package that fits your event.",
        next: "Digital Crate DJs confirms availability and sends your quote. Your date is locked in once the contract is signed and the deposit is paid.",
        action: i.school ? { label: "Plan your event", path: "plan" } : { label: "Build your package", path: "package" }
      });
    case "contract":
      return sent
        ? j({
            steps,
            current,
            title: "Sign your contract",
            now: i.cannotSignPay ? "Your contract is ready. A staff member allowed to sign and pay needs to sign it." : "Your contract is ready to review and sign.",
            next: "Then pay the deposit to lock in your date.",
            action: i.cannotSignPay ? null : { label: "Review & sign", tab: "billing" }
          })
        : j({
            steps,
            current,
            title: "Your quote is on the way",
            now: "Digital Crate DJs is checking availability and preparing your quote and contract.",
            next: "You'll get an email when it's ready to sign.",
            action: { label: "Message us", tab: "files" }
          });
    case "payment":
      return j({
        steps,
        current,
        title: i.paidCents > 0 ? "Pay the balance" : "Pay your deposit",
        now: i.cannotSignPay ? "Payments are made by staff allowed to sign and pay." : `${money(i.balanceCents)} due.`,
        next: i.paidCents > 0 ? "Then your DJ reviews the plan before the day." : "Your deposit locks in your date.",
        action: i.cannotSignPay ? null : { label: i.paidCents > 0 ? "Pay balance" : "Pay deposit", tab: "billing" }
      });
    case "planning":
      return j({
        steps,
        current,
        title: "Plan the music and timeline",
        now: i.school ? "Add the timeline, load-in, contacts, songs and clean-edit rules." : "Add your must-play songs, do-not-play list and the day's timeline.",
        next: i.balanceCents > 0 ? `${money(i.balanceCents)} balance still due before the event.` : "Your DJ reviews everything before the day.",
        action: { label: "Open the plan", tab: planTab }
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
