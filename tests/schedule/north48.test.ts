/**
 * Before monthly scheduling is switched on: two North 48 locations on the
 * same date, one confirmed and one open, through the real data path
 * (venue-nights feed → location matching → Hub month → draft → approve).
 * The members area is stubbed at the HTTP level; the database is the dev
 * in-memory one with test rows only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const MONTH = "2027-02";
const DATE = "2027-02-13";
const confirms: { night_id: string; wp_user_id: number; month: string }[] = [];

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "n48-"));
  const seed = join(dir, "seed.json");
  writeFileSync(seed, JSON.stringify({
    users: [],
    tables: {
      djs: [{ id: "dj-a", display_name: "DJ A" }, { id: "dj-b", display_name: "DJ B" }, { id: "dj-c", display_name: "DJ C" }],
      dj_hub_links: [{ dj_id: "dj-a", wp_user_id: 11 }, { dj_id: "dj-b", wp_user_id: 12 }, { dj_id: "dj-c", wp_user_id: 13 }],
      venues: [{
        id: "v-n48", name: "North 48", is_active: true, calendar_names: [],
        locations: [
          { id: "loc_ced", name: "North 48 Cedarburg", calendar_names: ["North 48 Cedarburg"], is_default: true },
          { id: "loc_ocon", name: "North 48 Oconomowoc", calendar_names: ["North 48 Ocon"], is_default: false }
        ]
      }],
      // The Oconomowoc branch asked for DJ C that night; the Cedarburg branch asked for DJ B.
      venue_night_plans: [
        { id: "p1", venue_id: "v-n48", night_date: DATE, location_id: "loc_ocon", dj_request_id: "dj-c" },
        { id: "p2", venue_id: "v-n48", night_date: DATE, location_id: "loc_ced", dj_request_id: "dj-b" }
      ],
      calendar_dj_names: [], dj_placement: [], venue_dj_demand: [], venue_shift_tags: [], schedule_items: [], schedule_drafts: [], residency_gigs: [], events: [], agent_runs: []
    }
  }));
  process.env.DEV_MEMORY_DB = "1";
  process.env.DEV_MEMORY_SEED = seed;
  process.env.INQUIRY_PARTNER_SECRET = "x".repeat(40);

  const night = (id: string, matched: string, state: string, dj: string | null) => ({ id, date: DATE, starts_at: `${DATE}T21:00:00-06:00`, ends_at: "2027-02-14T01:00:00-06:00", all_day: false, matched, state, dj: dj ? { name: dj, photo_url: null } : null, dj_text: dj ?? "" });
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (u.pathname.endsWith("/venue-nights")) {
      const names = (u.searchParams.get("names") ?? "").split("|");
      // Branch calendar names are sent before the venue's own name, so each night is credited to its own branch.
      expect(names.indexOf("North 48 Ocon")).toBeGreaterThanOrEqual(0);
      expect(names.indexOf("North 48 Ocon")).toBeLessThan(names.indexOf("North 48"));
      return json({ nights: [night("gcal_ced1", "North 48 Cedarburg", "confirmed", "DJ A"), night("gcal_ocon1", "North 48 Ocon", "open", null)] });
    }
    if (u.pathname.endsWith("/schedule-month")) {
      return json({
        month: MONTH, timezone: "America/Chicago",
        roster: [{ wp_user_id: 11, name: "DJ A", email: "a@x.test" }, { wp_user_id: 12, name: "DJ B", email: "b@x.test" }, { wp_user_id: 13, name: "DJ C", email: "c@x.test" }],
        availability: [{ wp_user_id: 12, day: DATE, status: "available", start: null, end: null }, { wp_user_id: 13, day: DATE, status: "available", start: null, end: null }],
        submitted: [12, 13], calendar_off: [],
        gigs: [
          { id: "gcal_ced1", date: DATE, starts_at: `${DATE}T21:00:00-06:00`, ends_at: "2027-02-14T01:00:00-06:00", all_day: false, state: "confirmed", dj_name: "DJ A", dj_wp_user_id: 11, dj_match: "exact" },
          { id: "gcal_ocon1", date: DATE, starts_at: `${DATE}T21:00:00-06:00`, ends_at: "2027-02-14T01:00:00-06:00", all_day: false, state: "open", dj_name: null, dj_wp_user_id: null, dj_match: "none" }
        ]
      });
    }
    if (u.pathname.endsWith("/schedule-confirm")) {
      const b = JSON.parse(String(init?.body));
      confirms.push(b);
      return json({ ok: true, state: "confirmed", dj_name: "DJ C" });
    }
    return new Response("not found", { status: 404 });
  }));
});
afterAll(() => vi.unstubAllGlobals());

describe("North 48: two locations, same date, one confirmed and one open", () => {
  it("drafts the open branch only, keeps the confirmed one, and keeps the branches separate", async () => {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { loadMonth, saveDraft } = await import("@/lib/schedule/data");
    const db = createAdminClient();
    const m = await loadMonth(db, MONTH);
    const keys = m.input.shifts.map((s) => [s.key, s.locationId, s.state]);
    expect(keys).toEqual([
      ["hub:gcal_ced1:v-n48:loc_ced", "loc_ced", "confirmed"],
      ["hub:gcal_ocon1:v-n48:loc_ocon", "loc_ocon", "open"]
    ]);
    // The Oconomowoc request came from venue_night_plans for location "ocon" only.
    expect(m.input.nightRequests).toEqual(expect.arrayContaining([{ venueId: "v-n48", locationId: "loc_ocon", date: DATE, djId: "dj-c" }]));

    const { items } = await saveDraft(db, MONTH, m, "test");
    const ced = items.find((i) => i.key.endsWith(":loc_ced"))!;
    const ocon = items.find((i) => i.key.endsWith(":loc_ocon"))!;
    expect(ced.status).toBe("already");
    expect(ced.djId).toBe("dj-a");
    expect(ocon.status).toBe("proposed");
    expect(ocon.djId).toBe("dj-c"); // requested by that branch, not the Cedarburg request for DJ B
    expect(ocon.reasons[0].code).toBe("night_request");
  });

  it("approval confirms only the open branch through the Hub, with stable ids", async () => {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { approveMonth } = await import("@/lib/schedule/approve");
    const results = await approveMonth(createAdminClient(), MONTH, { userId: null, label: "test" });
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(confirms).toEqual([{ night_id: "gcal_ocon1", month: MONTH, wp_user_id: 13, replace: false }]);
  });
});
