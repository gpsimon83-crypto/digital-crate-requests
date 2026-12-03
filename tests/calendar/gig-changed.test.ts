import { describe, it, expect, vi, beforeEach } from "vitest";

// Fake database + Google so the endpoint and the sync can run without services.
const db = {
  events: [{ id: "bk1", google_event_id: "ev1", starts_at: "2026-12-12T23:00:00.000Z", ends_at: "2026-12-13T05:00:00.000Z" }],
  schedule: [] as { google_event_id: string; starts_at: string }[],
  scheduleToken: "tok-1" as string | null
};
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      const q: Record<string, unknown> = {};
      let filter: [string, string] | null = null;
      q.select = () => q;
      q.eq = (k: string, v: string) => { filter = [k, v]; return q; };
      q.limit = async () => ({ data: db.events.filter((r) => !filter || (r as Record<string, string>)[filter[0]] === filter[1]), error: null });
      q.update = (vals: Record<string, string>) => ({ eq: async (_k: string, id: string) => { Object.assign(db.events.find((r) => r.id === id)!, vals); return { error: null }; } });
      q.delete = () => ({ neq: async () => ({ error: null }), in: async () => ({ error: null }) });
      q.upsert = async (rows: { google_event_id: string; starts_at: string }[]) => { if (table === "dj_schedule_entries") db.schedule.push(...rows); return { error: null }; };
      return q;
    }
  })
}));
vi.mock("@/lib/data/calendar-connection", () => ({
  getConnectionWithSecrets: async () => ({ accessToken: "a", refreshToken: "r", accessTokenExpiresAt: new Date(Date.now() + 3600e3).toISOString(), googleCalendarId: "main@cal", scheduleCalendarId: "dcdj@cal", scheduleSyncToken: db.scheduleToken, syncToken: null }),
  updateAccessToken: async () => {},
  updateSyncToken: async () => {},
  updateScheduleSyncToken: async (t: string | null) => { db.scheduleToken = t; },
  recordSyncResult: async () => {}
}));
vi.mock("@/lib/data/external-busy-blocks", () => ({ upsertBusyBlock: async () => {}, removeBusyBlock: async () => {}, clearAllBusyBlocks: async () => {} }));
const calls: string[] = [];
vi.mock("@/lib/google-calendar", () => ({
  refreshAccessToken: async () => ({ access_token: "a", expires_in: 3600 }),
  upsertGoogleEvent: async () => "x",
  deleteGoogleEvent: async () => {},
  listGoogleCalendars: async () => [],
  isOwnEvent: () => false,
  listGoogleEvents: async (_t: string, cal: string, token: string | null) => {
    calls.push(`list ${cal} ${token}`);
    return { events: [{ id: "ev1", status: "confirmed", summary: "Young Wedding - Rushie", start: { dateTime: "2026-12-14T00:00:00Z" }, end: { dateTime: "2026-12-14T06:00:00Z" } }], nextSyncToken: "tok-2", needsFullResync: false };
  },
  getGoogleEvent: async (_t: string, cal: string, id: string) => {
    calls.push(`get ${cal} ${id}`);
    return { id, status: "confirmed", start: { dateTime: "2026-12-14T00:00:00Z" }, end: { dateTime: "2026-12-14T06:00:00Z" } };
  }
}));

const KEY = "k".repeat(40);
const post = async (body: unknown, key?: string) => {
  const { POST } = await import("@/app/api/calendar/gig-changed/route");
  return POST(new Request("http://x/api/calendar/gig-changed", { method: "POST", headers: { "content-type": "application/json", ...(key ? { "x-dcdj-partner-key": key } : {}) }, body: JSON.stringify(body) }));
};

describe("POST /api/calendar/gig-changed", () => {
  beforeEach(() => { process.env.INQUIRY_PARTNER_SECRET = KEY; calls.length = 0; });

  it("refuses callers without the partner key", async () => {
    expect((await post({ eventId: "ev1" })).status).toBe(401);
    expect((await post({ eventId: "ev1" }, "wrong".repeat(10))).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("re-reads the DJ schedule calendar and moves a linked booking to Google's date", async () => {
    const res = await post({ eventId: "ev1" }, KEY);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ ok: true, connected: true, pulled: 1, bookingUpdated: true });
    expect(calls).toEqual(["list dcdj@cal tok-1", "get main@cal ev1"]);
    expect(db.schedule[0]).toMatchObject({ google_event_id: "ev1", starts_at: "2026-12-14T00:00:00Z" });
    expect(db.events[0]).toMatchObject({ starts_at: "2026-12-14T00:00:00.000Z", ends_at: "2026-12-14T06:00:00.000Z" });
    expect(db.scheduleToken).toBe("tok-2");
  });

  it("ignores a malformed event id but still re-reads the schedule", async () => {
    const json = await (await post({ eventId: "../../etc" }, KEY)).json();
    expect(json).toMatchObject({ ok: true, bookingUpdated: false });
    expect(calls.some((c) => c.startsWith("get"))).toBe(false);
  });
});
