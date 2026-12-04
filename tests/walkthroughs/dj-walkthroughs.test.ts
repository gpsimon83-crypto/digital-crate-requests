import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TOURS } from "@/lib/tours";
import { DJ_WALKTHROUGHS, DJ_PORTAL_TOUR } from "@/lib/dj-walkthroughs";

/* ---------- in-memory Supabase ---------- */
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
let tablesExist = true;
const session = { user: null as null | { id: string; app_metadata: Record<string, unknown> } };

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: "select" | "update" | "upsert" | "insert" = "select";
  let payload: Row | Row[] | null = null;
  let conflict: string[] = [];
  const rows = () => (db[table] ??= []);
  const run = (mode: "many" | "maybe") => {
    if (!tablesExist && table.startsWith("dj_walkthrough")) return { data: null, error: { code: "42P01", message: "relation does not exist" } };
    if (op === "insert") {
      rows().push(...(Array.isArray(payload) ? payload : [payload!]));
      return { data: null, error: null };
    }
    if (op === "upsert") {
      for (const p of Array.isArray(payload) ? payload : [payload!]) {
        const hit = rows().find((r) => conflict.every((k) => r[k] === p[k]));
        if (hit) Object.assign(hit, p);
        else rows().push({ ...p });
      }
      return { data: null, error: null };
    }
    const hit = rows().filter((r) => filters.every((f) => f(r)));
    if (op === "update") hit.forEach((r) => Object.assign(r, payload));
    return { data: mode === "maybe" ? hit[0] ?? null : hit, error: null };
  };
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
    not: (k: string, _op: string, v: unknown) => (filters.push((r) => (r[k] ?? null) !== v), q),
    order: () => q,
    insert: (p: Row | Row[]) => ((op = "insert"), (payload = p), q),
    update: (p: Row) => ((op = "update"), (payload = p), q),
    upsert: (p: Row | Row[], o?: { onConflict?: string }) => ((op = "upsert"), (payload = p), (conflict = (o?.onConflict ?? "id").split(",")), q),
    maybeSingle: () => Promise.resolve(run("maybe")),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run("many")).then(res, rej)
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: session.user } }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }) } }
  })
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const PENNY = "11111111-1111-4111-8111-111111111111";
const RUSHIE = "22222222-2222-4222-8222-222222222222";
const NOLOGIN = "33333333-3333-4333-8333-333333333333";
const as = (id: string | null, role?: string) => (session.user = id ? { id, app_metadata: role ? { role } : {} } : null);

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  db.djs = [
    { id: PENNY, display_name: "DJ Penny", auth_user_id: "u-penny", photo_url: null },
    { id: RUSHIE, display_name: "DJ Rushie", auth_user_id: "u-rushie", photo_url: null },
    { id: NOLOGIN, display_name: "DJ New", auth_user_id: null, photo_url: null }
  ];
  tablesExist = true;
  as(null);
});

describe("the DJ walkthrough list", () => {
  it("every entry is a real walkthrough that runs only in the DJ portal, with a title", () => {
    for (const w of DJ_WALKTHROUGHS) {
      const steps = TOURS[w.id];
      expect(steps?.length, w.id).toBeGreaterThan(0);
      expect(steps.every((s) => s.path.startsWith("/dj-dashboard")), w.id).toBe(true);
      expect(w.title).not.toBe(w.id);
      expect(w.summary.length, w.id).toBeGreaterThan(10);
    }
    expect(new Set(DJ_WALKTHROUGHS.map((w) => w.id)).size).toBe(DJ_WALKTHROUGHS.length);
  });
  it("the portal tour covers every page in the DJ menu", async () => {
    const { DJ_NAV_GROUPS } = await import("@/lib/dj-nav");
    const paths = new Set(TOURS[DJ_PORTAL_TOUR].map((s) => s.path));
    for (const item of DJ_NAV_GROUPS.flatMap((g) => g.items)) {
      if (item.external || item.href === "/dj-dashboard/notifications") continue;
      expect(paths.has(item.href), item.href).toBe(true);
    }
  });
});

describe("sending (Admin → DJ Walkthroughs)", async () => {
  const route = await import("@/app/api/admin/walkthroughs/route");
  const post = (body: unknown) => route.POST(new NextRequest("https://cratesdjs.com/api/admin/walkthroughs", { method: "POST", body: JSON.stringify(body) }));

  it("only owners and admins can send; managers can look", async () => {
    as("u-penny", "dj");
    expect((await route.GET()).status).toBe(403);
    expect((await post({ tourId: DJ_PORTAL_TOUR, audience: "all" })).status).toBe(403);
    as("u-mgr", "manager");
    expect((await route.GET()).status).toBe(200);
    expect((await post({ tourId: DJ_PORTAL_TOUR, audience: "all" })).status).toBe(403);
  });
  it("sends to all DJs with a notification each, and lists progress", async () => {
    as("u-admin", "admin");
    expect((await post({ tourId: DJ_PORTAL_TOUR, audience: "all" })).status).toBe(200);
    expect(db.notifications.map((n) => n.user_id).sort()).toEqual(["u-penny", "u-rushie"]);
    expect(db.notifications[0]).toMatchObject({ type: "walkthrough", entity_type: "walkthrough", title: "New walkthrough: Tour of the DJ portal" });
    (db.dj_walkthrough_progress ??= []).push({ dj_id: PENNY, tour_id: DJ_PORTAL_TOUR, status: "done" });
    const j = await (await route.GET()).json();
    const row = j.walkthroughs.find((w: { id: string }) => w.id === DJ_PORTAL_TOUR);
    expect(row.people).toEqual([
      { id: PENNY, name: "DJ Penny", status: "done" },
      { id: RUSHIE, name: "DJ Rushie", status: "new" }
    ]);
  });
  it("sends to chosen DJs only; refuses unknown walkthroughs and empty picks", async () => {
    as("u-admin", "owner");
    expect((await post({ tourId: "nope", audience: "all" })).status).toBe(400);
    expect((await post({ tourId: DJ_PORTAL_TOUR, audience: "some", djIds: [] })).status).toBe(400);
    expect((await post({ tourId: DJ_PORTAL_TOUR, audience: "some", djIds: [RUSHIE, "not-a-uuid"] })).status).toBe(200);
    expect(db.dj_walkthrough_sends[0]).toMatchObject({ audience: "some", dj_ids: [RUSHIE], active: true });
    expect(db.notifications.map((n) => n.user_id)).toEqual(["u-rushie"]);
  });
  it("Stop takes it back", async () => {
    as("u-admin", "admin");
    await post({ tourId: DJ_PORTAL_TOUR, audience: "all" });
    expect((await route.DELETE(new NextRequest(`https://cratesdjs.com/api/admin/walkthroughs?tourId=${DJ_PORTAL_TOUR}`, { method: "DELETE" }))).status).toBe(200);
    expect(db.dj_walkthrough_sends[0].active).toBe(false);
  });
  it("says to run the migration when the tables aren't there", async () => {
    tablesExist = false;
    as("u-admin", "admin");
    expect((await (await route.GET()).json()).ready).toBe(false);
    const r = await post({ tourId: DJ_PORTAL_TOUR, audience: "all" });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/0072_dj_walkthroughs/);
  });
});

describe("the DJ's side", async () => {
  const list = (await import("@/app/api/dj/walkthroughs/route")).GET;
  const progress = (await import("@/app/api/dj/walkthroughs/progress/route")).POST;
  const report = (tourId: string, status: string) => progress(new Request("https://cratesdjs.com/x", { method: "POST", body: JSON.stringify({ tourId, status }) }));

  beforeEach(() => {
    db.dj_walkthrough_sends = [
      { tour_id: DJ_PORTAL_TOUR, audience: "all", dj_ids: [], sent_at: "2026-12-02T10:00:00Z", active: true },
      { tour_id: "2026-11-21-flyer-mask", audience: "some", dj_ids: [RUSHIE], sent_at: "2026-12-01T10:00:00Z", active: true },
      { tour_id: "2026-11-15-flyer-shapes", audience: "all", dj_ids: [], sent_at: "2026-11-30T10:00:00Z", active: false }
    ];
    db.dj_walkthrough_progress = [];
  });

  it("a DJ sees only what was sent to them, newest first", async () => {
    as("u-penny", "dj");
    expect((await (await list()).json()).walkthroughs.map((w: { id: string }) => w.id)).toEqual([DJ_PORTAL_TOUR]);
    as("u-rushie", "dj");
    const j = await (await list()).json();
    expect(j.walkthroughs.map((w: { id: string; status: string }) => [w.id, w.status])).toEqual([
      [DJ_PORTAL_TOUR, "new"],
      ["2026-11-21-flyer-mask", "new"]
    ]);
  });
  it("records started, then done, and never goes back from done", async () => {
    as("u-penny", "dj");
    await report(DJ_PORTAL_TOUR, "started");
    expect(db.dj_walkthrough_progress[0]).toMatchObject({ dj_id: PENNY, status: "started" });
    await report(DJ_PORTAL_TOUR, "done");
    await report(DJ_PORTAL_TOUR, "started"); // replaying it
    expect(db.dj_walkthrough_progress).toHaveLength(1);
    expect(db.dj_walkthrough_progress[0].status).toBe("done");
    expect((await (await list()).json()).walkthroughs[0].status).toBe("done");
  });
  it("ignores unknown walkthroughs and logins without a DJ profile", async () => {
    as("u-penny", "dj");
    expect((await report("made-up", "done")).status).toBe(400);
    as("u-admin", "admin");
    expect(await (await report(DJ_PORTAL_TOUR, "done")).json()).toEqual({ ok: true, recorded: false });
    as(null);
    expect((await report(DJ_PORTAL_TOUR, "done")).status).toBe(401);
  });
});
