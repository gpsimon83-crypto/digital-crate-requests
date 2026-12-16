import { describe, expect, it } from "vitest";
import { clientJourney, portalTab } from "@/lib/portal-journey";

const base = { status: "inquiry", school: false, packageChosen: false, quoted: false, contractStatus: "none", totalDueCents: 0, paidCents: 0, balanceCents: 0, startsAt: "2027-02-07T00:00:00Z", now: new Date("2026-12-09T00:00:00Z") };
const states = (j: ReturnType<typeof clientJourney>) => j.steps.map((s) => s.state).join(",");

describe("client journey", () => {
  it("starts at the package: one name and one page for every event type", () => {
    const j = clientJourney(base);
    expect(j.current).toBe("package");
    expect(j.action).toEqual({ label: "Choose your package", path: "plan" });
    expect(clientJourney({ ...base, school: true }).action).toEqual({ label: "Choose your package", path: "plan" });
    expect(j.lock.items.map((x) => x.label)).toEqual(["Choose your package", "Sign your agreement", "Secure your date"]);
  });
  it("an office quote with no package chosen says the price is set, not that the client chose", () => {
    const j = clientJourney({ ...base, quoted: true, totalDueCents: 100, balanceCents: 100 });
    expect(j.lock.items[0]).toMatchObject({ label: "Your price is set", done: true, action: null });
    expect(j.steps[0].label).toBe("Quote");
    expect(clientJourney({ ...base, packageChosen: true }).lock.items[0]).toMatchObject({ label: "Package chosen", done: true });
  });
  it("waits on the quote, then asks for a signature", () => {
    expect(clientJourney({ ...base, packageChosen: true }).title).toMatch(/agreement is on the way/);
    const sign = clientJourney({ ...base, packageChosen: true, contractStatus: "sent" });
    expect(sign.action).toEqual({ label: "Review & sign", tab: "billing" });
    expect(clientJourney({ ...base, school: true, packageChosen: true, contractStatus: "sent", cannotSignPay: true }).action).toBeNull();
  });
  it("deposit paid moves on to planning, with the balance noted", () => {
    const j = clientJourney({ ...base, status: "confirmed", packageChosen: true, contractStatus: "signed", totalDueCents: 105000, paidCents: 30000, balanceCents: 75000 });
    expect(j.current).toBe("planning");
    expect(states(j)).toBe("done,done,done,current,todo");
    expect(j.steps[2].label).toBe("Deposit paid");
    expect(j.next).toMatch(/\$750/);
  });
  it("nothing paid yet asks for the deposit", () => {
    const j = clientJourney({ ...base, status: "confirmed", packageChosen: true, contractStatus: "signed", totalDueCents: 105000, balanceCents: 105000 });
    expect(j.current).toBe("payment");
    expect(j.title).toBe("Secure your date");
    expect(j.action?.label).toBe("Secure my date");
  });
  it("after the event, everything is done", () => {
    const j = clientJourney({ ...base, status: "ended", packageChosen: true, contractStatus: "signed", totalDueCents: 1000, paidCents: 1000 });
    expect(states(j)).toBe("done,done,done,done,done");
  });
});

describe("portal tabs", () => {
  it("old tab names still land on the right tab", () => {
    expect(portalTab("contracts", false)).toBe("billing");
    expect(portalTab("payments", false)).toBe("billing");
    expect(portalTab("conversations", false)).toBe("files");
    expect(portalTab("documents", true)).toBe("files");
    expect(portalTab("songs", true)).toBe("music");
    expect(portalTab("planner", false)).toBe("music");
    expect(portalTab("forms", true)).toBe("files");
    expect(portalTab(null, false)).toBe("overview");
  });
});

describe("lock in your date", () => {
  it("lists package, signature and deposit, each linked while it's open", () => {
    const j = clientJourney({ ...base, packageChosen: true, contractStatus: "sent", totalDueCents: 105000, balanceCents: 105000 });
    expect(j.lock.locked).toBe(false);
    expect(j.lock.items.map((x) => [x.key, x.done, x.action?.tab ?? null])).toEqual([
      ["package", true, null],
      ["contract", false, "billing"],
      ["deposit", false, "billing"]
    ]);
  });
  it("is locked once signed and the deposit is in", () => {
    expect(clientJourney({ ...base, status: "confirmed", packageChosen: true, contractStatus: "signed", totalDueCents: 105000, paidCents: 30000, balanceCents: 75000 }).lock.locked).toBe(true);
  });
  it("school staff who can't sign or pay see the steps without buttons", () => {
    const j = clientJourney({ ...base, school: true, packageChosen: true, contractStatus: "sent", totalDueCents: 1000, balanceCents: 1000, cannotSignPay: true });
    expect(j.lock.items.slice(1).map((x) => x.action)).toEqual([null, null]);
  });

  it("a project marked Confirmed with no price, contract or payment still asks the client to choose a package", () => {
    // Andrea's case: Confirmed in the office, no quote, no contract, nothing paid.
    const j = clientJourney({ ...base, status: "confirmed" });
    expect(j.steps.map((s) => [s.key, s.state])).toEqual([["package", "current"], ["contract", "todo"], ["payment", "todo"], ["planning", "todo"], ["event", "todo"]]);
    expect(j.lock.locked).toBe(false);
    expect(j.lock.items.map((x) => x.done)).toEqual([false, false, false]);
    expect(j.action).toEqual({ label: "Choose your package", path: "plan" });
  });

  it("Confirmed with a quote but no signed contract waits on the contract, not planning", () => {
    const j = clientJourney({ ...base, status: "confirmed", quoted: true, totalDueCents: 150000, balanceCents: 150000 });
    expect(j.current).toBe("contract");
    expect(j.lock.locked).toBe(false);
  });
});
