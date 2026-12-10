import { describe, expect, it, vi } from "vitest";

const activity: Record<string, unknown>[] = [];
const alerts: Record<string, unknown>[] = [];
vi.mock("@/lib/activity", () => ({ logActivity: async (a: Record<string, unknown>) => void activity.push(a) }));
vi.mock("@/lib/notify-submission", () => ({ notifyStaff: async (a: Record<string, unknown>) => void alerts.push(a) }));

import { isNewVisit, recordPortalOpen } from "@/lib/portal-opens";

function fakeDb(row: Record<string, unknown> | null, missing = false) {
  return {
    from: () => {
      const self = {
        select: () => self,
        eq: () => self,
        maybeSingle: async () => (missing ? { data: null, error: { message: "column portal_first_opened_at does not exist" } } : { data: row, error: null }),
        update: (p: Record<string, unknown>) => (Object.assign(row ?? {}, p), self),
        then: (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r)
      };
      return self;
    }
  } as never;
}
const viewer = { id: "u1", email: "katie@nosd.edu" };

describe("portal opens", () => {
  it("a new visit is the first open, or 30 minutes after the last", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(isNewVisit(null, now)).toBe(true);
    expect(isNewVisit("2026-12-10T11:45:00Z", now)).toBe(false);
    expect(isNewVisit("2026-12-10T11:30:00Z", now)).toBe(true);
  });
  it("the first open is recorded, logged and alerts the office once", async () => {
    const row: Record<string, unknown> = { title: "Winter Ball", portal_first_opened_at: null, portal_last_opened_at: null, portal_open_count: 0 };
    await recordPortalOpen(fakeDb(row), "e1", viewer, new Date("2026-12-10T12:00:00Z"));
    expect(row).toMatchObject({ portal_open_count: 1, portal_first_opened_at: "2026-12-10T12:00:00.000Z", portal_last_opened_by: "katie@nosd.edu" });
    expect(activity.at(-1)?.action).toBe("portal.first_opened");
    expect(alerts).toHaveLength(1);
    // A refresh a minute later: time updated, not a new visit.
    await recordPortalOpen(fakeDb(row), "e1", viewer, new Date("2026-12-10T12:01:00Z"));
    expect(row.portal_open_count).toBe(1);
    expect(row.portal_last_opened_at).toBe("2026-12-10T12:01:00.000Z");
    // The next day: a second visit, no second alert.
    await recordPortalOpen(fakeDb(row), "e1", viewer, new Date("2026-12-11T09:00:00Z"));
    expect(row.portal_open_count).toBe(2);
    expect(activity.at(-1)?.action).toBe("portal.opened");
    expect(alerts).toHaveLength(1);
  });
  it("does nothing before migration 0076", async () => {
    await expect(recordPortalOpen(fakeDb(null, true), "e1", viewer)).resolves.toBeUndefined();
  });
});
