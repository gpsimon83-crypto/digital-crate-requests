import { describe, expect, it } from "vitest";
import { balanceDueDate, buildInvoiceDraft, describeBalanceRule, invoicePayStatus, lineItemsText, parseBalanceRule } from "@/lib/invoices/build";
import { fillMergeFields } from "@/lib/merge-fields";

const ev = { title: "Smith Wedding", event_type: "Wedding", quoted_amount: null, final_amount: null, deposit_amount: null, package_id: null, package_snapshot: null };

describe("invoice lines", () => {
  it("no price, no package: no invoice", () => {
    expect(buildInvoiceDraft({ event: ev, planQuote: null, policy: null })).toBeNull();
  });
  it("a price set by the office becomes one service line", () => {
    const d = buildInvoiceDraft({ event: { ...ev, quoted_amount: 1 }, planQuote: null, policy: null })!;
    expect(d.lines).toEqual([{ kind: "service", name: "DJ entertainment: Wedding", cents: 100 }]);
    expect(d.totalCents).toBe(100);
    expect(d.depositCents).toBe(0);
    expect(d.source).toBe("price");
  });
  it("the client's package quote itemizes package, add-ons and included items", () => {
    const planQuote = { packageId: "p1", packageName: "The Hits", totalCents: 245000, depositCents: 73500, lines: [{ kind: "package" as const, name: "The Hits", cents: 180000 }, { kind: "addon" as const, name: "Ceremony", cents: 65000 }, { kind: "included" as const, name: "Wireless mic", cents: 0 }] };
    const d = buildInvoiceDraft({ event: { ...ev, quoted_amount: 2450, package_id: "p1", package_snapshot: { name: "The Hits", price: 1800, hours: 6, features: ["6 hours", "Dance lighting"] } }, planQuote, policy: { type: "percent", value: 30 } })!;
    expect(d.lines.map((l) => [l.name, l.cents])).toEqual([["The Hits", 180000], ["Ceremony", 65000], ["Wireless mic", 0]]);
    expect(d.totalCents).toBe(245000);
    expect(d.depositCents).toBe(73500);
    expect(d.packageHours).toBe(6);
    expect(d.includes).toEqual(["6 hours", "Dance lighting"]);
  });
  it("a different agreed price shows as its own adjustment line", () => {
    const d = buildInvoiceDraft({ event: { ...ev, final_amount: 1700, package_snapshot: { name: "The Hits", price: 1800 } }, planQuote: null, policy: null })!;
    expect(d.lines.at(-1)).toMatchObject({ kind: "adjustment", name: "Price adjustment", cents: -10000 });
    expect(d.totalCents).toBe(170000);
  });
  it("deposit: the project's, else the company policy, never more than the total", () => {
    expect(buildInvoiceDraft({ event: { ...ev, quoted_amount: 1000, deposit_amount: 250 }, planQuote: null, policy: { type: "percent", value: 30 } })!.depositCents).toBe(25000);
    expect(buildInvoiceDraft({ event: { ...ev, quoted_amount: 1000 }, planQuote: null, policy: { type: "percent", value: 30 } })!.depositCents).toBe(30000);
    expect(buildInvoiceDraft({ event: { ...ev, quoted_amount: 1 }, planQuote: null, policy: { type: "flat", value: 300 } })!.depositCents).toBe(100);
  });
  it("prints lines for the agreement", () => {
    expect(lineItemsText([{ kind: "package", name: "The Hits", cents: 180000 }, { kind: "included", name: "Mic", detail: "Included", cents: 0 }], 180000)).toBe("The Hits — $1,800.00\nMic — Included\nTotal — $1,800.00");
  });
});

describe("balance due", () => {
  const tz = "America/Chicago";
  it("before the event, in the event's own time zone", () => {
    // 7pm Chicago on June 6 is June 7 in UTC: the event day is still June 6.
    expect(balanceDueDate({ anchor: "before_event", amount: 14, unit: "days" }, { startsAt: "2027-06-07T00:00:00Z", signedAt: null, timeZone: tz })).toBe("2027-05-23");
    expect(balanceDueDate({ anchor: "before_event", amount: 1, unit: "months" }, { startsAt: "2027-03-31T18:00:00Z", signedAt: null, timeZone: tz })).toBe("2027-02-28");
    expect(balanceDueDate({ anchor: "before_event", amount: 0, unit: "days" }, { startsAt: "2027-06-07T00:00:00Z", signedAt: null, timeZone: tz })).toBe("2027-06-06");
  });
  it("after signing waits for the signature and never lands after the event", () => {
    const r = { anchor: "after_signing" as const, amount: 1, unit: "months" as const };
    expect(balanceDueDate(r, { startsAt: "2027-06-07T00:00:00Z", signedAt: null, timeZone: tz })).toBeNull();
    expect(balanceDueDate(r, { startsAt: "2027-06-07T00:00:00Z", signedAt: "2027-01-10T16:00:00Z", timeZone: tz })).toBe("2027-02-10");
    expect(balanceDueDate(r, { startsAt: "2027-01-20T00:00:00Z", signedAt: "2027-01-10T16:00:00Z", timeZone: tz })).toBe("2027-01-19");
  });
  it("reads and describes rules", () => {
    expect(parseBalanceRule({ anchor: "before_event", amount: 2, unit: "weeks" })).toEqual({ anchor: "before_event", amount: 2, unit: "weeks" });
    expect(parseBalanceRule({ anchor: "before_event", amount: -1, unit: "days" })).toBeNull();
    expect(parseBalanceRule({ anchor: "soon", amount: 1, unit: "days" })).toBeNull();
    expect(describeBalanceRule({ anchor: "before_event", amount: 1, unit: "weeks" })).toBe("1 week before the event");
    expect(describeBalanceRule({ anchor: "after_signing", amount: 2, unit: "months" })).toBe("2 months after the agreement is signed");
    expect(describeBalanceRule({ anchor: "before_event", amount: 0, unit: "days" })).toBe("on the event day");
  });
  it("pay status", () => {
    expect(invoicePayStatus(1000, 0, 300)).toBe("unpaid");
    expect(invoicePayStatus(1000, 300, 300)).toBe("deposit_paid");
    expect(invoicePayStatus(1000, 1000, 300)).toBe("paid");
  });
});

describe("agreement fields", () => {
  it("fill from the invoice, TBD when there isn't one", () => {
    expect(fillMergeFields("{{package_name}} / {{line_items}} / {{balance_due_terms}}", { packageName: "The Hits", lineItems: "The Hits — $1,800.00", balanceDueTerms: "14 days before the event" })).toBe("The Hits / The Hits — $1,800.00 / 14 days before the event");
    expect(fillMergeFields("{{invoice_number}} {{addons_list}}", {})).toBe("TBD None");
  });
});
