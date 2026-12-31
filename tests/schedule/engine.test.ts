import { describe, expect, it } from "vitest";
import { draftMonth, checkManualPick, localInstant, type DraftInput, type ShiftInput, type DjInput } from "@/lib/schedule/engine";

const TZ = "America/Chicago";
const at = (date: string, hm: string) => localInstant(date, hm, TZ);

function shift(p: Partial<ShiftInput> & { key: string; date: string }): ShiftInput {
  return {
    source: "hub", nightId: p.key, residencyGigId: null, venueId: "v-n48", venueName: "North 48", locationId: "", locationName: null,
    startsAt: at(p.date, "21:00"), endsAt: at(addDay(p.date), "01:00"), allDay: false, state: "open", currentDjId: null, currentDjName: null, tags: [],
    ...p
  };
}
function addDay(d: string) {
  return new Date(Date.parse(`${d}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
}
const dj = (id: string, wp: number, extra: Partial<DjInput> = {}): DjInput => ({ id, name: `DJ ${id.toUpperCase()}`, wpUserId: wp, strengths: [], readiness: null, ...extra });

function input(p: Partial<DraftInput>): DraftInput {
  return {
    month: "2027-02", timeZone: TZ, bufferMinutes: 60, shifts: [], djs: [], availability: new Map(), calendarOff: new Set(), busy: [], demand: [], nightRequests: [], requestCounts: new Map(), locks: new Map(),
    ...p
  };
}
const avail = (rows: [number, string, "available" | "limited" | "unavailable", string?, string?][]) => {
  const m = new Map<number, Map<string, { status: "available" | "limited" | "unavailable"; start: string | null; end: string | null }>>();
  for (const [wp, day, status, start, end] of rows) {
    const d = m.get(wp) ?? new Map();
    d.set(day, { status, start: start ?? null, end: end ?? null });
    m.set(wp, d);
  }
  return m;
};

describe("two North 48 locations on the same date", () => {
  const date = "2027-02-13";
  const ced = shift({ key: "hub:n1:v-n48:ced", date, locationId: "ced", locationName: "North 48 Cedarburg", state: "confirmed", currentDjId: "a", currentDjName: "DJ A" });
  const ocon = shift({ key: "hub:n2:v-n48:ocon", date, locationId: "ocon", locationName: "North 48 Oconomowoc" });
  const base = input({
    shifts: [ced, ocon],
    djs: [dj("a", 1), dj("b", 2)],
    busy: [{ djId: "a", startsAt: ced.startsAt!, endsAt: ced.endsAt!, label: "North 48 Cedarburg on 2027-02-13", shiftKey: ced.key }]
  });
  const items = draftMonth(base);

  it("keeps the two branches as two separate shifts", () => {
    expect(items.map((i) => i.key)).toEqual([ced.key, ocon.key]);
  });
  it("leaves the confirmed Cedarburg night exactly as it is", () => {
    const c = items.find((i) => i.key === ced.key)!;
    expect(c.status).toBe("already");
    expect(c.djId).toBe("a");
  });
  it("drafts only the open Oconomowoc night, never with the DJ already confirmed at Cedarburg", () => {
    const o = items.find((i) => i.key === ocon.key)!;
    expect(o.status).toBe("proposed");
    expect(o.djId).toBe("b");
  });
  it("a staff swap to the Cedarburg DJ is caught as a conflict", () => {
    const el = checkManualPick(base, ocon.key, "a", items.map((i) => ({ key: i.key, djId: i.djId })));
    expect(el.ok).toBe(false);
    expect(el.why[0].text).toMatch(/Cedarburg/);
  });
});

describe("drafting rules", () => {
  const d1 = "2027-02-05";
  it("an availability change affects the next draft", () => {
    const s = shift({ key: "s1", date: d1 });
    const before = draftMonth(input({ shifts: [s], djs: [dj("a", 1)], availability: avail([[1, d1, "available"]]) }));
    expect(before[0].djId).toBe("a");
    const after = draftMonth(input({ shifts: [s], djs: [dj("a", 1)], availability: avail([[1, d1, "unavailable"]]) }));
    expect(after[0].status).toBe("open");
    expect(after[0].blockers[0].text).toMatch(/unavailable/);
  });

  it("an N/A post on the shared calendar blocks the DJ", () => {
    const s = shift({ key: "s1", date: d1 });
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1)], calendarOff: new Set([`1|${d1}`]) }))[0];
    expect(it.status).toBe("open");
    expect(it.blockers[0].text).toMatch(/n\/a/i);
  });

  it("a DJ who didn't answer counts as available, labelled", () => {
    const it = draftMonth(input({ shifts: [shift({ key: "s1", date: d1 })], djs: [dj("a", 1)] }))[0];
    expect(it.status).toBe("proposed");
    expect(it.availability).toBe("Didn't answer");
    expect(it.reasons.some((r) => r.code === "assumed")).toBe(true);
  });

  it("prefers a DJ who answered available over one who didn't", () => {
    const it = draftMonth(input({ shifts: [shift({ key: "s1", date: d1 })], djs: [dj("a", 1), dj("b", 2)], availability: avail([[2, d1, "available"]]) }))[0];
    expect(it.djId).toBe("b");
  });

  it("overnight shifts: a Limited window that ends at midnight doesn't cover 9 PM to 1 AM", () => {
    const s = shift({ key: "s1", date: d1 });
    const short = draftMonth(input({ shifts: [s], djs: [dj("a", 1)], availability: avail([[1, d1, "limited", "18:00", "00:00"]]) }))[0];
    expect(short.status).toBe("open");
    const long = draftMonth(input({ shifts: [s], djs: [dj("a", 1)], availability: avail([[1, d1, "limited", "20:00", "02:00"]]) }))[0];
    expect(long.djId).toBe("a");
  });

  it("overlapping bookings (with the buffer) are conflicts, across midnight too", () => {
    const s = shift({ key: "s1", date: d1 });
    const busy = [{ djId: "a", startsAt: at(addDay(d1), "01:30"), endsAt: at(addDay(d1), "03:00"), label: "a late wedding" }];
    expect(draftMonth(input({ shifts: [s], djs: [dj("a", 1)], busy }))[0].status).toBe("open");
    const later = [{ djId: "a", startsAt: at(addDay(d1), "03:00"), endsAt: at(addDay(d1), "05:00"), label: "a later thing" }];
    expect(draftMonth(input({ shifts: [s], djs: [dj("a", 1)], busy: later }))[0].djId).toBe("a");
  });

  it("never puts one DJ on two overlapping nights in the same draft", () => {
    const a = shift({ key: "x1", date: d1, venueId: "v1" });
    const b = shift({ key: "x2", date: d1, venueId: "v2" });
    const items = draftMonth(input({ shifts: [a, b], djs: [dj("a", 1)] }));
    expect(items.filter((i) => i.djId === "a")).toHaveLength(1);
    expect(items.find((i) => i.djId !== "a")!.status).toBe("open");
  });

  it("a venue-requested DJ is picked when free", () => {
    const s = shift({ key: "s1", date: d1, locationId: "ocon" });
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], availability: avail([[1, d1, "available"], [2, d1, "available"]]), nightRequests: [{ venueId: "v-n48", locationId: "ocon", date: d1, djId: "b" }] }))[0];
    expect(it.djId).toBe("b");
    expect(it.reasons[0].code).toBe("night_request");
  });

  it("a request for one branch doesn't carry over to the other branch", () => {
    const s = shift({ key: "s1", date: d1, locationId: "ced" });
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], availability: avail([[1, d1, "available"], [2, d1, "available"]]), nightRequests: [{ venueId: "v-n48", locationId: "ocon", date: d1, djId: "b" }] }))[0];
    expect(it.reasons.some((r) => r.code === "night_request")).toBe(false);
  });

  it("a confirmed venue requirement wins, and an unavailable required DJ leaves the night open with the reason", () => {
    const s = shift({ key: "s1", date: d1 });
    const ok = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], availability: avail([[1, d1, "available"]]), demand: [{ venueId: "v-n48", locationId: "", djId: "b", kind: "required", weekdays: null }] }))[0];
    expect(ok.djId).toBe("b");
    const no = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], availability: avail([[2, d1, "unavailable"]]), demand: [{ venueId: "v-n48", locationId: "", djId: "b", kind: "required", weekdays: null }] }))[0];
    expect(no.status).toBe("open");
    expect(no.blockers[0].code).toBe("required_unavailable");
  });

  it("a growing DJ marked ready for a solo shift gets a suitable night", () => {
    const s = shift({ key: "s1", date: d1 });
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2, { readiness: "solo_regular" })] }))[0];
    expect(it.djId).toBe("b");
    expect(it.reasons.some((r) => r.code === "growth")).toBe(true);
  });

  it("locked nights survive regeneration", () => {
    const s = shift({ key: "s1", date: d1 });
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], availability: avail([[1, d1, "available"]]), locks: new Map([["s1", { djId: "b", backupDjId: null }]]) }))[0];
    expect(it.djId).toBe("b");
    expect(it.locked).toBe(true);
  });

  it("tagged nights are kept, not drafted", () => {
    const it = draftMonth(input({ shifts: [shift({ key: "s1", date: d1, state: "tagged", currentDjId: "a", currentDjName: "DJ A" })], djs: [dj("a", 1), dj("b", 2)] }))[0];
    expect(it.status).toBe("already");
    expect(it.reasons[0].text).toMatch(/Tagged/);
  });

  it("a conflict that appears after drafting is caught by the recheck", () => {
    const s = shift({ key: "s1", date: d1 });
    const base = input({ shifts: [s], djs: [dj("a", 1)] });
    const draft = draftMonth(base);
    expect(draft[0].djId).toBe("a");
    const later = { ...base, availability: avail([[1, d1, "unavailable"]]) };
    expect(checkManualPick(later, "s1", "a", draft.map((i) => ({ key: i.key, djId: i.djId }))).ok).toBe(false);
  });

  it("an unlinked DJ is never scheduled", () => {
    const it = draftMonth(input({ shifts: [shift({ key: "s1", date: d1 })], djs: [{ ...dj("a", 1), wpUserId: null }] }))[0];
    expect(it.status).toBe("open");
  });

  it("is deterministic", () => {
    const p = input({ shifts: [shift({ key: "s1", date: d1 }), shift({ key: "s2", date: "2027-02-06" })], djs: [dj("c", 3), dj("a", 1), dj("b", 2)] });
    expect(JSON.stringify(draftMonth(p))).toBe(JSON.stringify(draftMonth(p)));
  });
});

describe("last month counts most", () => {
  const d = "2027-02-06";
  it("the DJ who played the venue last month beats one with more older nights", () => {
    const s = shift({ key: "s1", date: d, venueId: "v-ck" });
    const recentPlays = new Map([["v-ck||a", { last: 0, older: 9 }], ["v-ck||b", { last: 1, older: 0 }]]);
    const it = draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], recentPlays }))[0];
    expect(it.djId).toBe("b");
    expect(it.reasons[0].text).toMatch(/last month/);
  });
  it("older history breaks ties between last month's DJs", () => {
    const s = shift({ key: "s1", date: d, venueId: "v-ck" });
    const recentPlays = new Map([["v-ck||a", { last: 1, older: 1 }], ["v-ck||b", { last: 1, older: 8 }]]);
    expect(draftMonth(input({ shifts: [s], djs: [dj("a", 1), dj("b", 2)], recentPlays }))[0].djId).toBe("b");
  });
});
