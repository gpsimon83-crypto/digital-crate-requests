import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { guessVenueType, musicRuleProblem, normalizeMusicRules, textOn } from "@/lib/venue/kinds";

/* ---------- in-memory Supabase ---------- */
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
function q(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const rows = () => (db[table] ??= []);
  const hit = () => rows().filter((r) => filters.every((f) => f(r)));
  const self = {
    select: () => self,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), self),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), self),
    order: () => self,
    limit: () => self,
    maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: hit(), error: null }).then(res)
  };
  return self;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: q }) }));
vi.mock("@/lib/data/requests", () => ({ createSongRequest: async (r: Row) => ({ id: "req1", ...r }) }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ paymentIntents: { create: async () => ({ id: "pi_1", client_secret: "sec" }) } }) }));

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const BAR = "22222222-2222-4222-8222-222222222222";
const DANCE = "33333333-3333-4333-8333-333333333333";
const BAR_NIGHT = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  db.venues = [
    { id: SCHOOL, venue_type: "school", is_active: true, portal_enabled: true, brand_colors: {}, music_rules: { cleanOnly: true, blockedArtists: ["Bad Artist"], blockedSongs: ["Nope Song - Someone"] } },
    { id: BAR, venue_type: "bar", is_active: true, portal_enabled: true, brand_colors: {}, music_rules: {} }
  ];
  db.events = [
    { id: DANCE, client_id: "c-school", venue_id: SCHOOL, status: "confirmed", entitlements: { live_requests: true } },
    { id: BAR_NIGHT, client_id: "c-bar", venue_id: BAR }
  ];
  db.clients = [
    { id: "c-school", auth_user_id: null, email: "office@school.org" },
    { id: "c-bar", auth_user_id: null, email: "bar@example.com" },
    { id: "c-parent", auth_user_id: "u-parent", email: "parent@example.com" }
  ];
  db.venue_managers = [
    { user_id: "u-teacher", venue_id: SCHOOL, is_active: true },
    { user_id: "u-barmgr", venue_id: BAR, is_active: true },
    { user_id: "u-gone", venue_id: SCHOOL, is_active: false }
  ];
});

describe("music rules", () => {
  const rules = normalizeMusicRules({ cleanOnly: true, blockedArtists: ["Bad Artist"], blockedSongs: ["Nope Song - Someone", "Anywhere Song"] });
  it("turns away explicit versions, blocked artists and blocked songs", () => {
    expect(musicRuleProblem(rules, { title: "Hit", artist: "Good Band", explicit: true })).toMatch(/clean version/);
    expect(musicRuleProblem(rules, { title: "Hit", artist: "Good Band", explicit: false })).toBeNull();
    expect(musicRuleProblem(rules, { title: "Anything", artist: "Bad Artist feat. Good Band" })).toMatch(/artist/);
    expect(musicRuleProblem(rules, { title: "Nope Song (Radio Edit)", artist: "Someone" })).toMatch(/isn't allowed/);
    expect(musicRuleProblem(rules, { title: "Nope Song", artist: "Someone Else Entirely" })).toBeNull();
    expect(musicRuleProblem(rules, { title: "anywhere song", artist: "Whoever" })).toMatch(/isn't allowed/);
  });
  it("cleans up what's saved", () => {
    expect(normalizeMusicRules({ cleanOnly: "yes", blockedArtists: [" A ", "A", 5, ""] })).toEqual({ cleanOnly: true, blockedArtists: ["A"], blockedSongs: [], note: "" });
  });
});

describe("venue types", () => {
  it("guesses a type from the name", () => {
    expect(guessVenueType("Ozaukee High School")).toBe("school");
    expect(guessVenueType("The Brass Tap Lounge")).toBe("bar");
    expect(guessVenueType("St. Mark's Church")).toBe("other");
    expect(guessVenueType("The Grand Ballroom")).toBe("event_venue");
  });
  it("picks readable text on school colors", () => {
    expect(textOn("#2E2580")).toBe("#ffffff");
    expect(textOn("#F7C6A6")).toBe("#111111");
  });
});

describe("school staff in the client portal", async () => {
  const { getPortalClient } = await import("@/lib/data/portal");
  it("a school's staff act as the client for that school's dances only", async () => {
    expect((await getPortalClient("u-teacher", DANCE))?.id).toBe("c-school");
    expect(await getPortalClient("u-teacher", BAR_NIGHT)).toBeNull();
  });
  it("a bar manager and a removed staff member get nothing", async () => {
    expect(await getPortalClient("u-barmgr", BAR_NIGHT)).toBeNull();
    expect(await getPortalClient("u-gone", DANCE)).toBeNull();
  });
  it("not when the school's portal is off", async () => {
    db.venues[0].portal_enabled = false;
    expect(await getPortalClient("u-teacher", DANCE)).toBeNull();
  });
  it("clients still see their own events", async () => {
    db.events.push({ id: "55555555-5555-4555-8555-555555555555", client_id: "c-parent", venue_id: null });
    expect((await getPortalClient("u-parent", "55555555-5555-4555-8555-555555555555"))?.id).toBe("c-parent");
  });
});

describe("student song requests", async () => {
  const { POST } = await import("@/app/api/requests/create-intent/route");
  const send = (body: Row) => POST(new NextRequest("https://www.cratesdjs.com/api/requests/create-intent", { method: "POST", body: JSON.stringify(body) }));
  it("a school dance turns away songs that break its rules, before any payment", async () => {
    const r = await send({ eventId: DANCE, songTitle: "Hit", artist: "Good Band", explicit: true, amountCents: 500 });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/clean version/);
    expect((await send({ eventId: DANCE, songTitle: "Hit", artist: "Good Band", explicit: false })).status).toBe(200);
  });
  it("a bar night has no such rules", async () => {
    expect((await send({ eventId: BAR_NIGHT, songTitle: "Hit", artist: "Bad Artist", explicit: true })).status).toBe(200);
  });
});
