import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildQuote, recommend, type PlanAddon, type PlanPackage } from "@/lib/plan/quote";

process.env.DEV_MEMORY_DB = "1";
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));

const pkg = (id: string, name: string, price: number, ent: PlanPackage["entitlements"], included: string[] = []): PlanPackage => ({ id, name, description: "", pricing_type: "fixed", price, hours: 3, features: [], entitlements: ent, included_addon_ids: included });
const ESS = pkg("ess", "Essentials", 850, {});
const EXP = pkg("exp", "Experience", 1050, { live_requests: true, lighting: true }, ["up"]);
const PRE = pkg("pre", "Premier", 1350, { live_requests: true, lighting: true, dj_towers: true, separate_sound: true }, ["up"]);
const ADDONS: PlanAddon[] = [
  { id: "up", name: "Uplighting", description: "", price: 250 },
  { id: "hr", name: "Extra hour", description: "", price: 175 }
];

describe("package guidance", () => {
  it("recommends the least expensive package that covers every yes, in one sentence", () => {
    expect(recommend([PRE, ESS, EXP], {})).toMatchObject({ packageId: "ess", covered: true });
    expect(recommend([PRE, ESS, EXP], { live_requests: true })).toMatchObject({ packageId: "exp", sentence: "Experience is the least expensive package that includes advance QR song requests." });
    expect(recommend([PRE, ESS, EXP], { lighting: true, live_requests: false })).toMatchObject({ packageId: "exp" });
    expect(recommend([PRE, ESS, EXP], { separate_sound: true })).toMatchObject({ packageId: "pre" });
    expect(recommend([ESS, EXP, PRE], { live_requests: true, lighting: true, separate_sound: true }).sentence).toBe("Premier is the least expensive package that includes advance QR song requests, upgraded lighting and uplighting and a separate sound area.");
  });
  it("says so when no package covers everything", () => {
    const r = recommend([ESS, EXP], { separate_sound: true });
    expect(r.covered).toBe(false);
    expect(r.sentence).toMatch(/a separate sound area isn't in any package/);
  });
});

describe("quote", () => {
  it("marks included add-ons, never charges them, and ignores duplicates", () => {
    const q = buildQuote({ pkg: EXP, addons: ADDONS, addonIds: ["up", "hr", "hr"], policy: { type: "percent", value: 30 }, eventDepositDollars: null });
    expect(q.lines).toEqual([
      { kind: "package", id: "exp", name: "Experience", cents: 105000 },
      { kind: "addon", id: "hr", name: "Extra hour", cents: 17500 },
      { kind: "included", id: "up", name: "Uplighting", cents: 0 }
    ]);
    expect(q.droppedAddonIds).toEqual(["up"]);
    expect([q.totalCents, q.depositCents, q.balanceCents]).toEqual([122500, 36750, 85750]);
  });
  it("recalculates when the package changes: an add-on Essentials doesn't include is charged there", () => {
    const q = buildQuote({ pkg: ESS, addons: ADDONS, addonIds: ["up"], policy: null, eventDepositDollars: null });
    expect(q.totalCents).toBe(110000);
    expect(q.depositSource).toBe("none");
  });
  it("deposit: the office's amount on the event wins, then the policy, never above the total", () => {
    expect(buildQuote({ pkg: ESS, addons: [], addonIds: [], policy: { type: "percent", value: 50 }, eventDepositDollars: 200 })).toMatchObject({ depositCents: 20000, depositSource: "event" });
    expect(buildQuote({ pkg: ESS, addons: [], addonIds: [], policy: { type: "flat", value: 2000 }, eventDepositDollars: null })).toMatchObject({ depositCents: 85000, balanceCents: 0 });
  });
  it("quote-priced packages can't be reserved online", () => {
    expect(buildQuote({ pkg: { ...ESS, pricing_type: "quote", price: null }, addons: [], addonIds: [], policy: null, eventDepositDollars: null }).priceable).toBe(false);
  });
});

describe("booking state and confirmation (server records only)", async () => {
  const { devStore, resetDevStore } = await import("@/lib/dev/memory-db");
  const server = await import("@/lib/plan/server");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const E = "00000000-0000-4000-8000-0000000000e1";
  beforeEach(() => {
    resetDevStore();
    const t = devStore().tables;
    t.events = [{ id: E, status: "inquiry", dj_id: null, is_test: false, venue_id: null, event_category: "school_dance", starts_at: "2027-03-06T01:00:00Z", ends_at: "2027-03-06T04:00:00Z", deposit_amount: 315 }];
    t.event_plans = [{ event_id: E, state: "awaiting_agreement", reserved_at: "2026-12-11T00:00:00Z", quote: { depositCents: 31500, totalCents: 105000 }, answers: {}, addon_ids: [] }];
    t.contracts = [];
    t.payments = [];
    t.event_invoices = [];
    t.djs = [{ id: "d1", is_test: false }];
  });

  it("derives the state from the agreement and verified deposit, never the status alone", () => {
    const plan = { reserved_at: "x", state: "awaiting_agreement", pay_link_opened_at: null } as never;
    expect(server.derivePlanState({ plan, contractStatus: "sent", paidCents: 0, depositCents: 31500, eventStatus: "confirmed" })).toBe("awaiting_agreement");
    expect(server.derivePlanState({ plan, contractStatus: "signed", paidCents: 0, depositCents: 31500, eventStatus: "inquiry" })).toBe("awaiting_deposit");
    expect(server.derivePlanState({ plan: { ...(plan as object), pay_link_opened_at: "y" } as never, contractStatus: "signed", paidCents: 10000, depositCents: 31500, eventStatus: "inquiry" })).toBe("payment_pending");
    expect(server.derivePlanState({ plan, contractStatus: "signed", paidCents: 31500, depositCents: 31500, eventStatus: "confirmed" })).toBe("confirmed");
  });

  it("confirms only once the agreement is signed and the QuickBooks retainer is recorded paid", async () => {
    const db = createAdminClient();
    const t = devStore().tables;
    t.contracts.push({ id: "k1", event_id: E, status: "sent", created_at: "2026-12-11T00:00:00Z" });
    expect(await server.finalizeReservation(db, E)).toBe("awaiting_agreement");
    t.contracts[0].status = "signed";
    expect(await server.finalizeReservation(db, E)).toBe("awaiting_deposit");
    t.event_invoices.push({ id: "i1", event_id: E, purpose: "retainer", invoice_number: "1001", total_cents: 31500, paid_cents: 10000, created_at: "2026-12-11T00:00:00Z" });
    expect(await server.finalizeReservation(db, E)).toBe("awaiting_deposit");
    expect(t.events[0].status).toBe("inquiry");
    t.event_invoices[0].paid_cents = 31500;
    expect(await server.finalizeReservation(db, E)).toBe("confirmed");
    expect(t.events[0].status).toBe("confirmed");
    // Safe to run again.
    expect(await server.finalizeReservation(db, E)).toBe("confirmed");
  });

  it("a verified Stripe deposit counts too; unverified or other kinds don't", async () => {
    const db = createAdminClient();
    const t = devStore().tables;
    t.payments.push({ event_id: E, kind: "balance", amount_cents: 50000, status: "succeeded" }, { event_id: E, kind: "deposit", amount_cents: 31500, status: "pending" });
    expect(await server.depositPaidCents(db, E)).toBe(0);
    t.payments.push({ event_id: E, kind: "deposit", amount_cents: 31500, status: "succeeded" });
    expect(await server.depositPaidCents(db, E)).toBe(31500);
  });

  it("date availability: past dates, a busy assigned DJ, and a fully booked roster are unavailable", async () => {
    const db = createAdminClient();
    const t = devStore().tables;
    const ev = { id: E, starts_at: "2027-03-06T01:00:00Z", ends_at: "2027-03-06T04:00:00Z", dj_id: null, is_test: false };
    expect((await server.dateAvailability(db, ev)).available).toBe(true);
    expect((await server.dateAvailability(db, { ...ev, starts_at: "2020-01-01T00:00:00Z" })).available).toBe(false);
    t.events.push({ id: "other", status: "confirmed", dj_id: "d1", is_test: false, starts_at: "2027-03-06T02:00:00Z", ends_at: "2027-03-06T05:00:00Z" });
    expect(await server.dateAvailability(db, ev)).toMatchObject({ available: false, reason: expect.stringMatching(/Every DJ is booked/) });
    expect(await server.dateAvailability(db, { ...ev, dj_id: "d1" })).toMatchObject({ available: false });
    expect(await server.dateAvailability(db, { ...ev, dj_id: "d2" })).toMatchObject({ available: true });
    // A test booking doesn't block a real one.
    t.events[1].is_test = true;
    expect((await server.dateAvailability(db, ev)).available).toBe(true);
  });

  it("a conflict found at confirmation is recorded, not confirmed", async () => {
    const db = createAdminClient();
    const t = devStore().tables;
    t.events[0].dj_id = "d1";
    t.events.push({ id: "other", status: "confirmed", dj_id: "d1", is_test: false, starts_at: "2027-03-06T02:00:00Z", ends_at: "2027-03-06T05:00:00Z" });
    t.contracts.push({ id: "k1", event_id: E, status: "signed", created_at: "2026-12-11T00:00:00Z" });
    t.event_invoices.push({ id: "i1", event_id: E, purpose: "retainer", invoice_number: "1001", total_cents: 31500, paid_cents: 31500, created_at: "2026-12-11T00:00:00Z" });
    expect(await server.finalizeReservation(db, E)).toBe("conflict");
    expect(t.events[0].status).toBe("inquiry");
  });
});

describe("Reserve My Date route: expired quotes, unavailable dates, retries", async () => {
  const who = globalThis as unknown as { __planTestUser: string };
  who.__planTestUser = "u-pay";
  vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "dev_user" ? { value: (globalThis as unknown as { __planTestUser: string }).__planTestUser } : undefined), getAll: () => [] }) }));
  vi.mock("@/lib/notify-submission", () => ({ alertStaffOfSubmission: async () => {} }));
  const { devStore, resetDevStore } = await import("@/lib/dev/memory-db");
  const { NextRequest } = await import("next/server");
  const route = await import("@/app/api/portal/events/[id]/plan/reserve/route");
  const E = "00000000-0000-4000-8000-0000000000e2";
  const V = "00000000-0000-4000-8000-0000000000f1";
  const post = (body: object) => route.POST(new NextRequest(`http://x/api/portal/events/${E}/plan/reserve`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: E }) });
  beforeEach(() => {
    resetDevStore();
    const s = devStore();
    s.users = [{ id: "u-pay", email: "pay@school.test", app_metadata: { role: "venue" } }, { id: "u-adv", email: "adv@school.test", app_metadata: { role: "venue" } }];
    const t = s.tables;
    t.platform_settings = [{ id: true, plan_settings: { enabled: true, depositType: "percent", depositValue: 30, quoteValidDays: 14, agreementTemplateId: null } }];
    t.service_categories = [{ id: "c1", slug: "school-events", name: "School Events", position: 0, is_active: true }];
    t.packages = [{ id: "p1", name: "Experience", description: "", price: 1050, hours: 3, features: [], is_active: true, position: 0, pricing_type: "fixed", quote_before_payment: false, entitlements: { live_requests: true } }];
    t.package_category_links = [{ package_id: "p1", category_id: "c1", position: 0 }];
    t.package_included_addons = [];
    t.package_addons = [];
    t.addon_category_links = [];
    t.venues = [{ id: V, venue_type: "school", is_active: true, portal_enabled: true }];
    t.venue_managers = [{ id: "m1", user_id: "u-pay", venue_id: V, is_active: true, can_sign_pay: true }, { id: "m2", user_id: "u-adv", venue_id: V, is_active: true, can_sign_pay: false }];
    t.clients = [{ id: "cl", first_name: "Sam", last_name: "Test", email: "office@school.test" }];
    t.events = [{ id: E, title: "Spring Fling", client_id: "cl", venue_id: V, status: "inquiry", event_category: "school_dance", is_test: true, dj_id: null, starts_at: "2027-05-01T00:00:00Z", ends_at: "2027-05-01T03:00:00Z", deposit_amount: null }];
    t.djs = [{ id: "d1", is_test: true }];
    t.event_plans = [{ event_id: E, state: "saved", package_id: "p1", addon_ids: [], answers: {}, quote: { packageId: "p1", totalCents: 105000, depositCents: 31500 }, quote_expires_at: "2026-11-01T00:00:00Z" }];
    t.contracts = [];
    t.payments = [];
    t.event_invoices = [];
    t.event_meetings = [];
    who.__planTestUser = "u-pay";
  });

  it("staff without sign & pay can't reserve", async () => {
    who.__planTestUser = "u-adv";
    expect((await post({ step: "start", reserveKey: "kkkkkkkkkk", acceptTotalCents: 105000 })).status).toBe(403);
  });

  it("an expired quote whose price changed asks the client to accept the new total, then reserves once", async () => {
    devStore().tables.packages[0].price = 1100;
    const r = await post({ step: "start", reserveKey: "key-aaaaaaaa", acceptTotalCents: 105000 });
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j).toMatchObject({ quoteChanged: true, quote: { totalCents: 110000, depositCents: 33000 } });
    expect(j.error).toMatch(/expired and today's total is \$1,100/);
    const ok = await post({ step: "start", reserveKey: "key-aaaaaaaa", acceptTotalCents: 110000 });
    expect(ok.status).toBe(200);
    const ev = devStore().tables.events[0];
    expect([ev.quoted_amount, ev.deposit_amount, ev.package_id]).toEqual([1100, 330, "p1"]);
    // A retry (same or another key) changes nothing.
    const again = await post({ step: "start", reserveKey: "key-bbbbbbbb", acceptTotalCents: 110000 });
    expect((await again.json()).repeated).toBe(true);
    // No agreement template: the office sends it; the client sees it's on the way.
    expect((await (await post({ step: "check" })).json()).availability.available).toBe(true);
    expect(devStore().tables.event_plans[0].state).toBe("awaiting_agreement");
  });

  it("an unavailable date is refused before anything is saved", async () => {
    devStore().tables.events.push({ id: "busy", status: "confirmed", dj_id: "d1", is_test: true, starts_at: "2027-05-01T01:00:00Z", ends_at: "2027-05-01T04:00:00Z" });
    const r = await post({ step: "start", reserveKey: "key-cccccccc", acceptTotalCents: 105000 });
    expect(r.status).toBe(409);
    expect((await r.json()).unavailable).toBe(true);
    expect(devStore().tables.event_plans[0].reserved_at).toBeUndefined();
  });
});

describe("add-on prices per package, and package order", async () => {
  const { addonPriceOn, byPrice } = await import("@/lib/plan/quote");
  const { parsePackageInput } = await import("@/lib/data/catalog");
  const hits = pkg("hits", "The Hits", 1800, {}, []);
  const premium = pkg("prem", "Premium", 2250, {}, ["cocktail"]);
  const elite = pkg("elite", "Elite", 2700, {}, ["cer", "cocktail"]);
  const band = { ...pkg("band", "Live Band + DJ", 6500, {}), pricing_type: "starting_at" as const };
  const quoted = { ...pkg("q", "Custom", 0, {}), pricing_type: "quote" as const, price: null };
  const cer: PlanAddon = { id: "cer", name: "Ceremony", description: "", price: 250 };

  it("sorts lowest price first, quote-priced last", () => {
    expect([elite, quoted, band, premium, hits].sort(byPrice).map((p) => p.name)).toEqual(["The Hits", "Premium", "Elite", "Live Band + DJ", "Custom"]);
  });
  it("uses the add-on's price on that package, else its normal price", () => {
    const hitsPriced = { ...hits, addon_prices: { cer: 650 } };
    expect(addonPriceOn(hitsPriced, cer)).toBe(650);
    expect(addonPriceOn(premium, cer)).toBe(250);
    expect(buildQuote({ pkg: hitsPriced, addons: [cer], addonIds: ["cer"], policy: null, eventDepositDollars: null }).totalCents).toBe(245000);
    // Included on Elite: never charged, whatever price is set.
    expect(buildQuote({ pkg: { ...elite, addon_prices: { cer: 999 } }, addons: [cer], addonIds: ["cer"], policy: null, eventDepositDollars: null }).totalCents).toBe(270000);
  });
  it("the editor's add-on prices are validated", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const ok = parsePackageInput({ addonPrices: { [id]: "$650", bad: 5, ["22222222-2222-4222-8222-222222222222"]: "" } }, { creating: false, canManagePayout: false });
    expect(ok.ok && ok.value.addonPrices).toEqual({ [id]: 650 });
    expect(parsePackageInput({ addonPrices: { [id]: -5 } }, { creating: false, canManagePayout: false }).ok).toBe(false);
  });
});
