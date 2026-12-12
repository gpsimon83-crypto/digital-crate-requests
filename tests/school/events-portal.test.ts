import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { bookingProgress, liveRequestsEligible, nextAction, normalizeSchoolMusic } from "@/lib/school/events";
import { dominantColors } from "@/lib/venue/logo-colors";

/* ---------- in-memory Supabase ---------- */
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const jsonPath = (r: Row, col: string) => {
  const [c, key] = col.split("->>");
  const v = r[c] as Row | null | undefined;
  return key ? (v == null ? null : (v[key] ?? null)) : (v ?? null);
};
function orFilter(expr: string) {
  const parts = expr.split(",").map((p) => {
    const m = p.match(/^(.+?)\.(is|neq|eq)\.(.*)$/)!;
    return (r: Row) => {
      const v = jsonPath(r, m[1]);
      if (m[2] === "is") return v == null;
      if (m[2] === "neq") return v != null && String(v) !== m[3];
      return String(v) === m[3];
    };
  });
  return (r: Row) => parts.some((f) => f(r));
}
function q(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const rows = () => (db[table] ??= []);
  const hit = () => rows().filter((r) => filters.every((f) => f(r)));
  let patch: Row | null = null;
  // Like Postgres: the rows matched before the update are the ones returned.
  const run = () => {
    const rs = hit();
    if (patch) for (const r of rs) Object.assign(r, patch);
    return rs;
  };
  const self = {
    select: () => self,
    update: (p: Row) => ((patch = p), self),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), self),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), self),
    or: (expr: string) => (filters.push(orFilter(expr)), self),
    order: () => self,
    limit: () => self,
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(res)
  };
  return self;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: q }) }));

let currentUser: { id: string; email: string } | null = null;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: currentUser } }) } }) }));

const alerts: Row[] = [];
vi.mock("@/lib/notify-submission", () => ({ alertStaffOfSubmission: async (a: Row) => void alerts.push(a) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/automations-engine", () => ({ runAutomations: async () => {} }));
vi.mock("@/lib/data/contracts", () => ({ signContractForClient: async () => ({ id: "k1", status: "signed" }) }));
vi.mock("@/lib/data/requests", () => ({ createSongRequest: async (r: Row) => ({ id: "req1", ...r }) }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ paymentIntents: { create: async () => ({ id: "pi_1", client_secret: "sec" }) } }) }));
vi.mock("@/lib/data/payments", () => ({ listEventPayments: async () => [], computeBalance: () => ({ totalDueCents: 100000, paidCents: 0, balanceCents: 100000 }) }));
vi.mock("@/lib/comm/server", () => ({ requireStaffUser: async () => ({ userId: "staff1", email: "office@dcdjs.com" }) }));
vi.mock("@/lib/data/events", () => ({
  createEvent: async (i: { title: string; venueId?: string; clientId?: string; startsAt: string; endsAt?: string; status?: string }) => {
    const row = { id: "99999999-9999-4999-8999-999999999999", title: i.title, venue_id: i.venueId ?? null, client_id: i.clientId ?? null, starts_at: i.startsAt, ends_at: i.endsAt ?? null, status: i.status, package_id: null, package_snapshot: null, final_amount: null };
    db.events.push(row);
    return row;
  }
}));

const PLUS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ESSENTIALS = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
vi.mock("@/lib/school/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/school/server")>()),
  schoolPackages: async () => [
    { id: ESSENTIALS, name: "School Essentials", description: "", pricing_type: "starting_at", price: 850, hours: 3, features: [], quote_before_payment: false, included_addons: [], entitlements: { live_requests: false } },
    { id: PLUS, name: "School Plus", description: "", pricing_type: "starting_at", price: 1050, hours: 3, features: [], quote_before_payment: false, included_addons: [], entitlements: { live_requests: true } }
  ]
}));

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const BAR = "22222222-2222-4222-8222-222222222222";
const DANCE = "33333333-3333-4333-8333-333333333333";
const BAR_NIGHT = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  alerts.length = 0;
  currentUser = { id: "u-teacher", email: "teacher@school.org" };
  db.venues = [
    { id: SCHOOL, venue_type: "school", is_active: true, portal_enabled: true, brand_colors: {}, music_rules: { cleanOnly: true } },
    { id: BAR, venue_type: "bar", is_active: true, portal_enabled: true, brand_colors: {}, music_rules: {} }
  ];
  db.events = [
    { id: DANCE, title: "Homecoming 2026", client_id: "c-school", venue_id: SCHOOL, status: "inquiry", package_id: null, package_snapshot: null, entitlements: null, starts_at: "2026-10-03T00:00:00Z", day_timeline: [{ time: "7:00 PM", label: "Doors open" }, { time: "", label: "" }], venue_load_in_notes: "North gym door", do_not_play: ["Song X"], school_music: { cleanEdits: "radio_edits", cues: [{ time: "9:30 PM", label: "Crowning" }] }, guest_request_settings: {} },
    { id: BAR_NIGHT, title: "Friday", client_id: "c-bar", venue_id: BAR, status: "confirmed", guest_request_settings: {} }
  ];
  db.clients = [
    { id: "c-school", auth_user_id: null, email: "office@school.org" },
    { id: "c-bar", auth_user_id: "u-bar", email: "bar@example.com" }
  ];
  db.venue_managers = [
    { id: "m1", user_id: "u-teacher", venue_id: SCHOOL, is_active: true, can_sign_pay: false },
    { id: "m2", user_id: "u-principal", venue_id: SCHOOL, is_active: true, can_sign_pay: true }
  ];
});

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (url: string, body: Row) => new NextRequest(`https://www.cratesdjs.com${url}`, { method: "POST", body: JSON.stringify(body) });

describe("booking progress and next step come from the event's records", () => {
  it("walks Choose package → Review quote → Confirm booking", () => {
    expect(bookingProgress({ status: "inquiry" }).map((s) => s.state)).toEqual(["current", "todo", "todo"]);
    expect(bookingProgress({ status: "inquiry", package_id: PLUS }).map((s) => s.state)).toEqual(["done", "current", "todo"]);
    expect(bookingProgress({ status: "inquiry", package_id: PLUS, quoted_amount: 1050, contract_status: "sent" }).map((s) => s.state)).toEqual(["done", "current", "current"]);
    // Marked Confirmed with no package, price or contract: still asks for a package.
    expect(bookingProgress({ status: "confirmed" }).map((s) => s.state)).toEqual(["current", "todo", "todo"]);
    expect(bookingProgress({ status: "confirmed", package_id: PLUS, quoted_amount: 1050, contract_status: "signed" }).map((s) => s.state)).toEqual(["done", "done", "done"]);
  });
  it("names one next action", () => {
    expect(nextAction({ status: "inquiry" }).key).toBe("package");
    expect(nextAction({ status: "inquiry", package_id: PLUS }).key).toBe("wait_quote");
    expect(nextAction({ status: "inquiry", package_id: PLUS, contract_status: "sent" }).key).toBe("sign");
    expect(nextAction({ status: "confirmed", contract_status: "signed", balanceCents: 500 }).key).toBe("pay");
    expect(nextAction({ status: "confirmed", contract_status: "signed", balanceCents: 0 }).key).toBe("plan");
    // Marked Confirmed with nothing behind it: choose a package, then wait on the quote.
    expect(nextAction({ status: "confirmed" }).key).toBe("package");
    expect(nextAction({ status: "confirmed", quoted: true }).key).toBe("wait_quote");
  });
  it("live requests need a confirmed booking that includes them", () => {
    expect(liveRequestsEligible({ status: "inquiry", entitlements: { live_requests: true } })).toBe(false);
    expect(liveRequestsEligible({ status: "confirmed", entitlements: { live_requests: false } })).toBe(false);
    expect(liveRequestsEligible({ status: "confirmed", entitlements: { live_requests: true } })).toBe(true);
  });
  it("cleans the music plan", () => {
    expect(normalizeSchoolMusic({ cleanEdits: "anything", cues: [{ time: "9", label: "" }, { time: "9:30", label: " Last song " }] })).toEqual({ cleanEdits: "clean_only", cleanNotes: "", cues: [{ time: "9:30", label: "Last song" }] });
  });
});

describe("Request this package", async () => {
  const { POST } = await import("@/app/api/portal/events/[id]/school-package/route");
  const send = (body: Row, id = DANCE) => POST(post(`/api/portal/events/${id}/school-package`, body), ctx(id));

  it("saves the package on the event once, however many times it's sent", async () => {
    const first = await send({ packageId: PLUS, requestKey: "key-aaaaaaaa" });
    expect(first.status).toBe(200);
    const again = await send({ packageId: PLUS, requestKey: "key-aaaaaaaa" });
    expect((await again.json()).repeated).toBe(true);
    expect(alerts).toHaveLength(1);
    const ev = db.events[0];
    expect(ev.package_id).toBe(PLUS);
    expect((ev.package_snapshot as Row).name).toBe("School Plus");
    expect(ev.entitlements).toEqual({ live_requests: true });
  });
  it("a new choice replaces the request and alerts the office again", async () => {
    await send({ packageId: PLUS, requestKey: "key-aaaaaaaa" });
    await send({ packageId: ESSENTIALS, requestKey: "key-bbbbbbbb" });
    expect(db.events[0].package_id).toBe(ESSENTIALS);
    expect(db.events[0].entitlements).toEqual({ live_requests: false });
    expect(alerts).toHaveLength(2);
  });
  it("can't change a booked dance, needs a real package, and is only for school events", async () => {
    db.events[0].status = "confirmed";
    expect((await send({ packageId: PLUS, requestKey: "key-cccccccc" })).status).toBe(409);
    db.events[0].status = "inquiry";
    expect((await send({ packageId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", requestKey: "key-cccccccc" })).status).toBe(400);
    expect((await send({ packageId: PLUS })).status).toBe(400);
    currentUser = { id: "u-bar", email: "bar@example.com" };
    expect((await send({ packageId: PLUS, requestKey: "key-dddddddd" }, BAR_NIGHT)).status).toBe(400);
  });
  it("someone from another school gets nothing", async () => {
    currentUser = { id: "u-stranger", email: "x@y.z" };
    expect((await send({ packageId: PLUS, requestKey: "key-eeeeeeee" })).status).toBe(403);
  });
});

describe("signing and paying are limited to staff marked Can sign & pay", async () => {
  const sign = (await import("@/app/api/portal/events/[id]/sign/route")).POST;
  const pay = (await import("@/app/api/portal/events/[id]/pay/route")).POST;
  it("a teacher without it is refused", async () => {
    expect((await sign(post(`/api/portal/events/${DANCE}/sign`, { fullName: "Pat Teacher" }), ctx(DANCE))).status).toBe(403);
    expect((await pay(post(`/api/portal/events/${DANCE}/pay`, { kind: "deposit", amountCents: 5000 }), ctx(DANCE))).status).toBe(403);
  });
  it("a staff member with it can sign and pay", async () => {
    currentUser = { id: "u-principal", email: "principal@school.org" };
    expect((await sign(post(`/api/portal/events/${DANCE}/sign`, { fullName: "Pat Principal" }), ctx(DANCE))).status).toBe(200);
    expect((await pay(post(`/api/portal/events/${DANCE}/pay`, { kind: "deposit", amountCents: 5000 }), ctx(DANCE))).status).toBe(200);
  });
  it("a client on their own event is unaffected", async () => {
    currentUser = { id: "u-bar", email: "bar@example.com" };
    expect((await sign(post(`/api/portal/events/${BAR_NIGHT}/sign`, { fullName: "Bar Owner" }), ctx(BAR_NIGHT))).status).toBe(200);
  });
});

describe("live QR requests", async () => {
  const { POST } = await import("@/app/api/requests/create-intent/route");
  const send = (eventId: string) => POST(post("/api/requests/create-intent", { eventId, songTitle: "Hit", artist: "Good Band" }));
  it("closed for a school dance until it's confirmed with a package that includes them", async () => {
    expect((await send(DANCE)).status).toBe(403);
    db.events[0].entitlements = { live_requests: true };
    expect((await send(DANCE)).status).toBe(403);
    db.events[0].status = "confirmed";
    expect((await send(DANCE)).status).toBe(200);
  });
  it("paused by the DJ means paused, for any event", async () => {
    db.events[1].guest_request_settings = { requestsPaused: true };
    expect((await send(BAR_NIGHT)).status).toBe(423);
  });
  it("a bar night needs no package", async () => {
    expect((await send(BAR_NIGHT)).status).toBe(200);
  });
});

describe("Duplicate for next year", async () => {
  const { POST } = await import("@/app/api/admin/events/[id]/duplicate/route");
  const send = (body: Row, id = DANCE) => POST(post(`/api/admin/events/${id}/duplicate`, body), ctx(id));
  it("needs a later date and the office's confirmation", async () => {
    expect((await send({ startsAt: "2027-10-02T00:00:00Z" })).status).toBe(400);
    expect((await send({ startsAt: "2025-10-02T00:00:00Z", confirmed: true })).status).toBe(400);
    expect((await send({ startsAt: "2027-10-02T00:00:00Z", confirmed: true }, BAR_NIGHT)).status).toBe(400);
  });
  it("carries the venue, load-in, rules and timeline labels, and nothing about money", async () => {
    db.events[0].package_id = PLUS;
    db.events[0].package_snapshot = { name: "School Plus" };
    db.events[0].final_amount = 1050;
    const r = await send({ startsAt: "2027-10-02T00:00:00Z", endsAt: "2027-10-02T03:00:00Z", title: "Homecoming 2027", confirmed: true });
    expect(r.status).toBe(200);
    expect((await r.json()).id).toBe("99999999-9999-4999-8999-999999999999");
    const copy = db.events.find((e) => e.id === "99999999-9999-4999-8999-999999999999")!;
    expect(copy).toMatchObject({ title: "Homecoming 2027", venue_id: SCHOOL, client_id: "c-school", status: "inquiry", venue_load_in_notes: "North gym door", do_not_play: ["Song X"], package_id: null, package_snapshot: null, final_amount: null });
    expect(copy.day_timeline).toEqual([{ time: "", label: "Doors open" }]);
    expect(copy.school_music).toMatchObject({ cleanEdits: "radio_edits", cues: [{ time: "", label: "Crowning" }] });
    expect(String(copy.internal_notes)).toMatch(/Confirm the date/);
    // The original keeps its package.
    expect(db.events[0].package_id).toBe(PLUS);
  });
});

describe("school colors from a logo", () => {
  it("finds the two main colors, skipping white and black", () => {
    const px: number[] = [];
    const add = (rgb: number[], n: number) => {
      for (let i = 0; i < n; i++) px.push(...rgb, 255);
    };
    add([255, 255, 255], 500);
    add([0, 0, 0], 100);
    add([20, 40, 120], 300); // navy
    add([22, 42, 118], 50); // navy, anti-aliased
    add([240, 180, 10], 200); // gold
    expect(dominantColors(px)).toEqual([expect.stringMatching(/^#1[45]2[89A]7/), expect.stringMatching(/^#F0B40A$/)]);
  });
});
