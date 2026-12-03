import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hasWorkAccess, workPageAllowed } from "@/lib/work-access";
import { stripMoney } from "@/lib/strip-money";

/* ---------- fakes: the signed-in session, a few tables, the data layer ---------- */
type U = { id: string; email: string; app_metadata: Record<string, unknown> };
const session = { user: null as U | null, aal: { currentLevel: "aal1", nextLevel: "aal1" } };
const users: Record<string, U> = {};
const as = (id: string | null, meta: Record<string, unknown> = {}) => {
  session.user = id ? { id, email: `${id}@example.com`, app_metadata: meta } : null;
  if (session.user) users[id!] = session.user;
};

const djs = [
  { id: "dj-gmo", display_name: "DJ Grand Master O", auth_user_id: "u-gmo" },
  { id: "dj-penny", display_name: "DJ Penny", auth_user_id: "u-penny" },
  { id: "dj-staff", display_name: "DJ Peace", auth_user_id: "u-admin" },
  { id: "dj-nologin", display_name: "DJ New", auth_user_id: null }
];
const EVENTS = [
  { id: "ev-penny", dj_id: "dj-penny", client_id: "c1", title: "Lee Wedding", event_code: "W1", final_amount: 2500, quoted_amount: 2400, deposit_amount: 500, package_snapshot: { name: "Elite", price: 2400, pricing_type: "fixed" }, clients: { email: "lee@example.com", first_name: "Ann" } },
  { id: "ev-gmo", dj_id: "dj-gmo", client_id: "c1", title: "GMO Party", event_code: "P1", final_amount: 900, quoted_amount: 900, deposit_amount: 100, clients: { email: "lee@example.com", first_name: "Ann" } }
];
const updates: Record<string, unknown>[] = [];
const metaWrites: { id: string; meta: Record<string, unknown> }[] = [];

function q(rows: Record<string, unknown>[]) {
  const f: [string, unknown][] = [];
  const api = {
    select: () => api,
    eq: (k: string, v: unknown) => (f.push([k, v]), api),
    is: () => api,
    maybeSingle: async () => ({ data: rows.find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    insert: async () => ({ error: null })
  };
  return api;
}
const authClient = () => ({
  auth: {
    getUser: async () => ({ data: { user: session.user } }),
    mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: session.aal, error: null }) }
  }
});
vi.mock("@supabase/ssr", () => ({ createServerClient: () => authClient() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => authClient() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (t: string) => q(t === "djs" ? djs : t === "events" ? EVENTS : []),
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: users[id] ?? null } }),
        updateUserById: async (id: string, p: { app_metadata: Record<string, unknown> }) => {
          metaWrites.push({ id, meta: p.app_metadata });
          return { error: null };
        }
      }
    }
  })
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/data/events", () => ({
  getEvent: async (id: string) => structuredClone(EVENTS.find((e) => e.id === id)),
  listEvents: async () => structuredClone(EVENTS),
  updateEvent: async (id: string, u: Record<string, unknown>) => (updates.push(u), { ...structuredClone(EVENTS.find((e) => e.id === id)), ...u }),
  deriveEventStatus: (s: string) => s,
  createEvent: async (e: Record<string, unknown>) => ({ id: "new", ...e })
}));
vi.mock("@/lib/data/payments", () => ({
  listEventPayments: async () => [{ amount_cents: 50000, status: "succeeded", kind: "deposit" }],
  computeBalance: () => ({ totalDueCents: 250000, paidCents: 50000, balanceCents: 200000 }),
  listPaymentsForClient: async () => [{ amount_cents: 50000 }]
}));
vi.mock("@/lib/data/clients", () => ({
  listClients: async () => [{ id: "c1", first_name: "Ann" }],
  getClient: async () => ({ id: "c1", first_name: "Ann", events: [{ id: "ev-penny", title: "Lee Wedding", final_amount: 2500, quoted_amount: 2400 }] }),
  updateClient: async (_id: string, v: Record<string, unknown>) => ({ id: "c1", ...v }),
  deleteClient: async () => undefined,
  createClientRecord: async () => ({ id: "c2" })
}));
vi.mock("@/lib/data/contract-change-orders", () => ({ diffTrackedFields: () => [], recordChangeOrderIfSigned: async () => undefined, listChangeOrdersForEvent: async () => [{ changes: [{ label: "Final amount", oldValue: "$1", newValue: "$2" }] }] }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => undefined }));

const WORK = { role: "dj", work_access: true };

beforeEach(() => {
  session.aal = { currentLevel: "aal1", nextLevel: "aal1" };
  delete process.env.ADMIN_MFA_REQUIRED;
  updates.length = 0;
  metaWrites.length = 0;
  as("u-admin", { role: "admin" });
  as("u-penny", { role: "dj" });
  as(null);
});

describe("who has Work access", () => {
  it("only DJ logins with the flag set to true", () => {
    expect(hasWorkAccess({ app_metadata: WORK })).toBe(true);
    expect(hasWorkAccess({ app_metadata: { work_access: true } })).toBe(true); // older DJ logins have no role
    expect(hasWorkAccess({ app_metadata: { role: "dj" } })).toBe(false);
    expect(hasWorkAccess({ app_metadata: { role: "dj", work_access: "true" } })).toBe(false);
    expect(hasWorkAccess({ app_metadata: { role: "dj", work_access: false } })).toBe(false);
    expect(hasWorkAccess({ app_metadata: { role: "client", work_access: true } })).toBe(false);
    expect(hasWorkAccess({ app_metadata: { role: "venue", work_access: true } })).toBe(false);
    expect(hasWorkAccess(null)).toBe(false);
  });
  it("opens the four Work tabs (not the invoice) and two-factor setup", () => {
    for (const p of ["/admin/events", "/admin/events/abc", "/admin/clients", "/admin/clients/abc", "/admin/venues", "/admin/venues/abc", "/admin/security/two-factor"]) expect(workPageAllowed(p), p).toBe(true);
    for (const p of ["/admin", "/admin/finance", "/admin/djs", "/admin/events/abc/invoice", "/admin/eventsX", "/admin/security", "/admin/settings", "/analytics"]) expect(workPageAllowed(p), p).toBe(false);
  });
});

describe("stripMoney", () => {
  it("drops every amount at any depth and keeps the rest", () => {
    const out = stripMoney({ title: "Lee", final_amount: 1, quotedAmount: 2, deposit_amount: 3, paid_cents: 4, package_snapshot: { name: "Elite", price: 5 }, events: [{ id: "e", total_cents: 6, starts_at: "x" }], expected_guests: 120 });
    expect(out).toEqual({ title: "Lee", package_snapshot: { name: "Elite" }, events: [{ id: "e", starts_at: "x" }], expected_guests: 120 });
  });
});

describe("admin pages (middleware)", async () => {
  const { middleware } = await import("@/middleware");
  const go = (p: string) => middleware(new NextRequest(`https://cratesdjs.com${p}`));
  const where = (r: Response) => r.headers.get("location") ?? `status ${r.status}`;

  it("Work access: the four tabs open, everything else goes to Projects", async () => {
    as("u-gmo", WORK);
    for (const p of ["/admin/events", "/admin/events/ev-penny", "/admin/clients/c1", "/admin/venues"]) expect((await go(p)).status, p).toBe(200);
    for (const p of ["/admin", "/admin/finance", "/admin/djs", "/admin/events/ev-penny/invoice", "/analytics"]) expect(where(await go(p)), p).toBe("https://cratesdjs.com/admin/events");
  });
  it("a DJ without it, and a client with a forged flag, are still sent to sign in", async () => {
    as("u-penny", { role: "dj" });
    expect(where(await go("/admin/events"))).toMatch(/\/dj-dashboard\/login\?.*error=admin_only/);
    as("u-client", { role: "client", work_access: true });
    expect(where(await go("/admin/clients"))).toMatch(/\/dj-dashboard\/login/);
  });
  it("staff are unchanged", async () => {
    as("u-admin", { role: "admin" });
    for (const p of ["/admin", "/admin/finance", "/admin/events/x/invoice"]) expect((await go(p)).status, p).toBe(200);
  });
  it("two-factor rules apply to Work access too", async () => {
    process.env.ADMIN_MFA_REQUIRED = "true";
    as("u-gmo", WORK);
    expect(where(await go("/admin/events"))).toMatch(/\/admin\/security\/two-factor/);
    expect((await go("/admin/security/two-factor")).status).toBe(200);
  });
});

describe("contacts API", async () => {
  const list = (await import("@/app/api/admin/clients/route")).GET;
  const one = (await import("@/app/api/admin/clients/[id]/route")).GET;
  const del = (await import("@/app/api/admin/clients/[id]/route")).DELETE;
  const pays = (await import("@/app/api/admin/clients/[id]/payments/route")).GET;
  const P = { params: Promise.resolve({ id: "c1" }) };
  const R = new NextRequest("https://cratesdjs.com/api/admin/clients/c1");

  it("the contact list is staff and Work access only (it used to answer any login)", async () => {
    as(null);
    expect((await list()).status).toBe(401);
    for (const meta of [{ role: "dj" }, { role: "client" }, { role: "venue", work_access: true }, { role: "client", work_access: true }]) {
      as("u-x", meta);
      expect((await list()).status, JSON.stringify(meta)).toBe(403);
    }
    as("u-gmo", WORK);
    expect((await list()).status).toBe(200);
    as("u-admin", { role: "admin" });
    expect((await list()).status).toBe(200);
  });
  it("Work access sees a contact without the booked amounts, and can't delete or see payments", async () => {
    as("u-gmo", WORK);
    const c = await (await one(R, P)).json();
    expect(c.client.events[0]).toEqual({ id: "ev-penny", title: "Lee Wedding" });
    expect((await pays(R, P)).status).toBe(403);
    expect((await del(R, P)).status).toBe(403);
    as("u-penny", { role: "dj" });
    expect((await pays(R, P)).status).toBe(403); // any login used to get these
    as("u-admin", { role: "admin" });
    expect((await (await one(R, P)).json()).client.events[0].final_amount).toBe(2500);
    expect((await pays(R, P)).status).toBe(200);
  });
});

describe("projects API", async () => {
  const route = await import("@/app/api/admin/events/[id]/route");
  const listRoute = await import("@/app/api/admin/events/route");
  const P = (id: string) => ({ params: Promise.resolve({ id }) });
  const get = (id: string) => route.GET(new NextRequest(`https://cratesdjs.com/api/admin/events/${id}`), P(id));
  const patch = (id: string, body: unknown) => route.PATCH(new NextRequest(`https://cratesdjs.com/api/admin/events/${id}`, { method: "PATCH", body: JSON.stringify(body) }), P(id));

  it("Work access opens any project with no money in it", async () => {
    as("u-gmo", WORK);
    const r = await get("ev-penny");
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.money).toBe(false);
    expect(j.payments).toEqual([]);
    expect(j.balance).toBeNull();
    expect(j.changeOrders).toEqual([]);
    expect(JSON.stringify(j.event)).not.toMatch(/amount|price|2500|2400/);
    expect(j.event.package_snapshot).toEqual({ name: "Elite" }); // the package name stays; its price and pricing type go
  });
  it("on their own gig they see it as its DJ always has", async () => {
    as("u-gmo", WORK);
    const j = await (await get("ev-gmo")).json();
    expect(j.money).toBe(true);
    expect(j.event.final_amount).toBe(900);
  });
  it("a DJ without Work access still only opens their own gigs", async () => {
    as("u-penny", { role: "dj" });
    expect((await get("ev-gmo")).status).toBe(403);
  });
  it("Work access edits projects but can't set the amount or delete", async () => {
    as("u-gmo", WORK);
    expect((await patch("ev-penny", { finalAmount: 1 })).status).toBe(403);
    const ok = await patch("ev-penny", { title: "Lee & Kim Wedding" });
    expect(ok.status).toBe(200);
    expect(updates.at(-1)).toEqual({ title: "Lee & Kim Wedding" });
    expect(JSON.stringify(await ok.json())).not.toMatch(/amount/);
    expect((await route.DELETE(new NextRequest("https://cratesdjs.com/x", { method: "DELETE" }), P("ev-penny"))).status).toBe(403);
  });
  it("the Projects list: everything without money with ?scope=work; their DJ pages keep only their gigs", async () => {
    as("u-gmo", WORK);
    const all = await (await listRoute.GET(new NextRequest("https://cratesdjs.com/api/admin/events?scope=work"))).json();
    expect(all.events.map((e: { id: string }) => e.id)).toEqual(["ev-penny", "ev-gmo"]);
    expect(JSON.stringify(all.events)).not.toMatch(/amount|price/);
    const mine = await (await listRoute.GET(new NextRequest("https://cratesdjs.com/api/admin/events"))).json();
    expect(mine.events.map((e: { id: string }) => e.id)).toEqual(["ev-gmo"]);
    as("u-penny", { role: "dj" });
    const penny = await (await listRoute.GET(new NextRequest("https://cratesdjs.com/api/admin/events?scope=work"))).json();
    expect(penny.events.map((e: { id: string }) => e.id)).toEqual(["ev-penny"]);
  });
});

describe("turning Work access on (DJ Team)", async () => {
  const { GET, POST } = await import("@/app/api/admin/djs/[id]/work-access/route");
  const call = (id: string, on: unknown) => POST(new NextRequest("https://cratesdjs.com/x", { method: "POST", body: JSON.stringify({ on }) }), { params: Promise.resolve({ id }) });

  it("owners and admins can; managers and DJs can't", async () => {
    as("u-gmo", { role: "dj" });
    as("u-mgr", { role: "manager" });
    expect((await call("dj-gmo", true)).status).toBe(403);
    as("u-gmo", WORK);
    expect((await call("dj-gmo", true)).status).toBe(403);
    as("u-admin", { role: "admin" });
    const r = await call("dj-gmo", true);
    expect(r.status).toBe(200);
    expect(metaWrites.at(-1)).toEqual({ id: "u-gmo", meta: { role: "dj", work_access: true } });
    await call("dj-gmo", false);
    expect(metaWrites.at(-1)?.meta.work_access).toBe(false); // explicit off: Supabase merges metadata
  });
  it("only for DJ logins", async () => {
    as("u-admin", { role: "admin" });
    expect((await call("dj-staff", true)).status).toBe(409); // already staff
    expect((await call("dj-nologin", true)).status).toBe(409); // no login yet
    expect((await call("dj-gmo", "yes")).status).toBe(400);
    const s = await (await GET(new NextRequest("https://cratesdjs.com/x"), { params: Promise.resolve({ id: "dj-staff" }) })).json();
    expect(s).toMatchObject({ staff: true, eligible: false });
  });
});
