/**
 * Plan Your Event: package guidance and the quote. Pure functions, shared by
 * the portal page (instant updates) and the server (the numbers that count).
 * Safe to import in client code.
 */

export type Need = "live_requests" | "lighting" | "separate_sound";
export type Capability = Need | "dj_towers";

export const NEED_QUESTIONS: { key: Need; question: string; short: string; hint: string }[] = [
  { key: "live_requests", question: "Do you want students to request songs ahead of time with a QR code?", short: "Advance QR song requests", hint: "Students scan a code and request songs before the dance. Your DJ reviews every request." },
  { key: "lighting", question: "Do you want upgraded lighting and uplighting?", short: "Upgraded lighting and uplighting", hint: "More dance-floor effects, plus uplighting around the room to set the mood." },
  { key: "separate_sound", question: "Do you need a separate sound area?", short: "Separate sound area", hint: "Background music for an entrance, lobby or photo area, apart from the dance floor." }
];

export const CAPABILITY_LABEL: Record<Capability, string> = {
  live_requests: "advance QR song requests",
  lighting: "upgraded lighting and uplighting",
  separate_sound: "a separate sound area",
  dj_towers: "illuminated DJ towers"
};

export interface PlanPackage {
  id: string;
  name: string;
  description: string;
  pricing_type: "fixed" | "starting_at" | "quote";
  price: number | null;
  hours: number | null;
  features: string[];
  /** What the package includes, by capability. */
  entitlements: Partial<Record<Capability, boolean>>;
  /** Catalog add-ons the package already includes. */
  included_addon_ids: string[];
  /** Add-on prices on this package where they differ from the add-on's normal price. */
  addon_prices?: Record<string, number>;
}

/** What an add-on costs on this package: its price there, else its normal price. */
export function addonPriceOn(pkg: PlanPackage | null, addon: PlanAddon): number {
  return pkg?.addon_prices?.[addon.id] ?? addon.price;
}

/** Lowest price first; packages priced by quote last. */
export function byPrice(a: PlanPackage, b: PlanPackage): number {
  const pa = a.pricing_type !== "quote" && a.price != null ? a.price : Infinity;
  const pb = b.pricing_type !== "quote" && b.price != null ? b.price : Infinity;
  return pa - pb || a.name.localeCompare(b.name);
}

export interface PlanAddon {
  id: string;
  name: string;
  description: string;
  price: number;
}

export type Answers = Partial<Record<Need, boolean | null>> & { questions?: string };

export interface DepositPolicy {
  type: "percent" | "flat";
  value: number;
}

export interface QuoteLine {
  kind: "package" | "addon" | "included";
  id: string;
  name: string;
  cents: number;
}

export interface Quote {
  packageId: string;
  packageName: string;
  lines: QuoteLine[];
  totalCents: number;
  depositCents: number;
  balanceCents: number;
  /** Where the deposit amount came from. */
  depositSource: "event" | "policy" | "none";
  /** Selected add-ons dropped because the package already includes them. */
  droppedAddonIds: string[];
  priceable: boolean;
}

const cents = (dollars: number) => Math.round(dollars * 100);

export const isPriceable = (p: Pick<PlanPackage, "pricing_type" | "price">) => p.pricing_type !== "quote" && p.price != null;

/** An add-on counts as included when the package links it as included. */
export function includedIn(pkg: PlanPackage, addonId: string) {
  return pkg.included_addon_ids.includes(addonId);
}

/**
 * The least expensive priced package that covers every "yes", with one
 * sentence saying why. With no "yes" answers, the least expensive package.
 */
export function recommend(packages: PlanPackage[], answers: Answers): { packageId: string | null; sentence: string; covered: boolean } {
  const wants = NEED_QUESTIONS.map((q) => q.key).filter((k) => answers[k] === true);
  const priced = packages.filter(isPriceable).sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
  if (!priced.length) return { packageId: null, sentence: "These packages are priced by quote. Pick one and DCDJs will send your price.", covered: false };
  const fits = priced.filter((p) => wants.every((w) => p.entitlements[w] === true));
  const list = (keys: Capability[]) => {
    const l = keys.map((k) => CAPABILITY_LABEL[k]);
    return l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`;
  };
  if (fits.length) {
    const p = fits[0];
    const sentence = wants.length
      ? `${p.name} is the least expensive package that includes ${list(wants)}.`
      : `${p.name} covers the essentials at the lowest price; add anything else you need below.`;
    return { packageId: p.id, sentence, covered: true };
  }
  // Nothing covers everything: the package that covers the most, cheapest first.
  const best = [...priced].sort((a, b) => wants.filter((w) => b.entitlements[w]).length - wants.filter((w) => a.entitlements[w]).length || (a.price ?? 0) - (b.price ?? 0))[0];
  const missing = wants.filter((w) => !best.entitlements[w]);
  return { packageId: best.id, sentence: `${best.name} comes closest; ${list(missing)} isn't in any package, so add it below or ask on a planning call.`, covered: false };
}

/**
 * The quote for a package and add-ons. Included add-ons are listed at $0
 * and never charged; duplicates are ignored. Deposit: the amount the office
 * set on the event, else the business's deposit policy, never above the total.
 */
export function buildQuote(input: { pkg: PlanPackage; addons: PlanAddon[]; addonIds: string[]; policy: DepositPolicy | null; eventDepositDollars: number | null }): Quote {
  const { pkg } = input;
  const priceable = isPriceable(pkg);
  const lines: QuoteLine[] = [{ kind: "package", id: pkg.id, name: pkg.name, cents: priceable ? cents(pkg.price!) : 0 }];
  const seen = new Set<string>();
  const dropped: string[] = [];
  for (const id of input.addonIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const a = input.addons.find((x) => x.id === id);
    if (!a) continue;
    if (includedIn(pkg, id)) {
      dropped.push(id);
      continue;
    }
    lines.push({ kind: "addon", id, name: a.name, cents: cents(addonPriceOn(pkg, a)) });
  }
  for (const id of pkg.included_addon_ids) {
    const a = input.addons.find((x) => x.id === id);
    if (a) lines.push({ kind: "included", id, name: a.name, cents: 0 });
  }
  const totalCents = lines.reduce((n, l) => n + l.cents, 0);
  let depositCents = 0;
  let depositSource: Quote["depositSource"] = "none";
  if (input.eventDepositDollars != null && input.eventDepositDollars > 0) {
    depositCents = cents(input.eventDepositDollars);
    depositSource = "event";
  } else if (input.policy && input.policy.value > 0) {
    depositCents = input.policy.type === "percent" ? Math.round((totalCents * input.policy.value) / 100) : cents(input.policy.value);
    depositSource = "policy";
  }
  depositCents = Math.min(depositCents, totalCents);
  return { packageId: pkg.id, packageName: pkg.name, lines, totalCents, depositCents, balanceCents: totalCents - depositCents, depositSource, droppedAddonIds: dropped, priceable };
}

export const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Hours booked from the event's times (for the "packages include 3 hours" note). */
export function bookedHours(startsAt: string | null, endsAt: string | null): number | null {
  if (!startsAt || !endsAt) return null;
  const h = (Date.parse(endsAt) - Date.parse(startsAt)) / 3600_000;
  return h > 0 && h < 24 ? Math.round(h * 4) / 4 : null;
}
