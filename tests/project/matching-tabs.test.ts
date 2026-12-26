import { describe, expect, it } from "vitest";
import { projectTabFor, SHARED_PROJECT_TABS } from "@/lib/project-tabs";
import { summaryFromBuilder, summaryFromPlan } from "@/lib/client-package";
import { pathMatches } from "@/lib/tours";

describe("project tabs match the client's", () => {
  it("uses the client's names and order", () => {
    expect(SHARED_PROJECT_TABS.map((t) => t.label)).toEqual(["Overview", "Music & Planning", "Contract & Payments", "Forms", "Messages & Files"]);
  });
  it("opens old office tab names on the matching tab", () => {
    expect(projectTabFor("Details")).toBe("overview");
    expect(projectTabFor("Agreement")).toBe("billing");
    expect(projectTabFor("Financials")).toBe("billing");
    expect(projectTabFor("Activity")).toBe("files");
    expect(projectTabFor("Files")).toBe("files");
    expect(projectTabFor("Files", "#wedding-basics")).toBe("music");
    expect(projectTabFor("billing")).toBe("billing");
    expect(projectTabFor("nonsense")).toBeNull();
    expect(projectTabFor(null)).toBeNull();
  });
  it("tours written with old tab names still match the new tab", () => {
    expect(pathMatches("/admin/events/*?tab=Agreement", "/admin/events/abc", new URLSearchParams("tab=billing"))).toBe(true);
    expect(pathMatches("/admin/events/*?tab=billing", "/admin/events/abc", new URLSearchParams("tab=Financials"))).toBe(true);
    expect(pathMatches("/admin/events/*?tab=overview", "/admin/events/abc", new URLSearchParams(""))).toBe(true);
    expect(pathMatches("/admin/events/*?tab=billing", "/admin/events/abc", new URLSearchParams("tab=files"))).toBe(false);
  });
});

describe("the client's package reads the same everywhere", () => {
  const quote = {
    packageId: "p1", packageName: "Premium Wedding", totalCents: 250000, depositCents: 50000, balanceCents: 200000, depositSource: "policy" as const, droppedAddonIds: [], priceable: true,
    lines: [{ kind: "package" as const, id: "p1", name: "Premium Wedding", cents: 220000 }, { kind: "addon" as const, id: "a1", name: "Uplighting", cents: 30000 }, { kind: "included" as const, id: "a2", name: "Ceremony sound", cents: 0 }]
  };
  it("a saved Plan Your Event quote", () => {
    const s = summaryFromPlan({ state: "saved", quote, quoteExpiresAt: "2099-01-01T00:00:00Z" })!;
    expect(s.packageName).toBe("Premium Wedding");
    expect(s.statusLabel).toBe("Saved quote");
    expect(s.totalCents).toBe(250000);
    expect(s.depositCents).toBe(50000);
    expect(s.lines.find((l) => l.label === "Ceremony sound")?.included).toBe(true);
  });
  it("booking steps and expiry", () => {
    expect(summaryFromPlan({ state: "awaiting_deposit", quote, quoteExpiresAt: null })!.statusLabel).toBe("Deposit next");
    expect(summaryFromPlan({ state: "confirmed", quote, quoteExpiresAt: "2000-01-01T00:00:00Z" })!.statusLabel).toBe("Booked");
    expect(summaryFromPlan({ state: "saved", quote, quoteExpiresAt: "2000-01-01T00:00:00Z" })!.statusLabel).toBe("Quote expired");
    expect(summaryFromPlan({ state: "draft", quote: null, quoteExpiresAt: null })).toBeNull();
  });
  it("a package builder selection", () => {
    const b = { baseCents: 100000, lines: [{ lineItemId: "x", label: "Extra hour", quantity: 2, chargedQuantity: 2, unitPriceCents: 20000, amountCents: 40000, requiresQuote: false, note: null }], overtimeCents: 0, overtimeNote: null, adjustments: [], travelCents: 5000, subtotalCents: 145000, deals: [], discountCents: 0, feeCents: 0, fees: [], taxCents: 0, totalCents: 145000, depositCents: 30000, requiresQuote: false, flooredAtMinimum: false };
    const s = summaryFromBuilder({ status: "requested", price_snapshot: b }, "Classic")!;
    expect(s.statusLabel).toBe("Sent for review");
    expect(s.lines.map((l) => l.label)).toEqual(["Base price", "Extra hour × 2", "Travel"]);
    expect(summaryFromBuilder({ status: "draft", price_snapshot: b }, "Classic")).toBeNull();
  });
});
