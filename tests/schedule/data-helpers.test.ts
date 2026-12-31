import { describe, expect, it } from "vitest";
import { djKey, nightWindow } from "@/lib/schedule/data";

describe("calendar names and times", () => {
  it("matches DJ names however the calendar writes them", () => {
    expect(djKey("DJ J.Prime")).toBe(djKey("J Prime"));
    expect(djKey("JPrime")).toBe(djKey("dj j.prime"));
    expect(djKey("DJ Omertà")).toBe(djKey("Omerta"));
    expect(djKey("Dj Peace")).toBe("peace");
  });
  it("treats placeholder times (1 hour at 4 AM or 8 AM) as that date's night", () => {
    const w = nightWindow("2027-02-06", "2027-02-06T04:00:00-06:00", "2027-02-06T05:00:00-06:00", false);
    expect(w.start).toBe("2027-02-06T23:00:00.000Z"); // 5 PM Chicago
    expect(w.end).toBe("2027-02-07T09:00:00.000Z"); // 3 AM Chicago
  });
  it("keeps real evening times", () => {
    const w = nightWindow("2027-02-06", "2027-02-06T20:00:00-06:00", "2027-02-07T01:00:00-06:00", false);
    expect(w.start).toBe("2027-02-06T20:00:00-06:00");
  });
});
