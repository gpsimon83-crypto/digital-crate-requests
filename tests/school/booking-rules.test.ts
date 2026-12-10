import { describe, expect, it } from "vitest";
import { confirmBooking, type ConfirmDeps } from "@/lib/security/booking-confirmation";
import { invoiceStatus, quickBooksRetainerPaidCents, validateInvoice, withQuickBooksPaid } from "@/lib/data/invoices";
import { conversationOwes } from "@/lib/conversation-state";

function deps(o: { status?: string; signed?: boolean; stripeDeposit?: number; school?: { retainerCents: number; retainerPaidCents: number } | null; env?: Partial<ConfirmDeps["env"]> }): ConfirmDeps & { confirmed: boolean } {
  const d = {
    confirmed: false,
    getEvent: async (id: string) => ({ id, status: o.status ?? "pending_confirmation", dj_id: "dj", starts_at: "2027-02-07T01:00:00Z" }),
    hasSignedContract: async () => !!o.signed,
    depositPaidCents: async () => o.stripeDeposit ?? 0,
    confirmGuarded: async () => ((d.confirmed = true), { result: "confirmed" as const, conflictEventId: null }),
    schoolRule: async () => (o.school ? { school: true, ...o.school } : { school: false, retainerCents: 0, retainerPaidCents: 0 }),
    env: { requireContract: false, requireDeposit: false, ...o.env }
  };
  return d;
}
const confirm = (d: ConfirmDeps) => confirmBooking({ eventId: "e1", isStaff: true }, d);

describe("a school's date: signed contract + retainer", () => {
  it("an accepted quote alone doesn't confirm", async () => {
    const d = deps({ school: { retainerCents: 30000, retainerPaidCents: 0 } });
    expect((await confirm(d)).status).toBe(409);
    expect(d.confirmed).toBe(false);
  });
  it("signed but the QuickBooks invoice is only linked (nothing paid) doesn't confirm", async () => {
    const d = deps({ signed: true, school: { retainerCents: 30000, retainerPaidCents: 0 } });
    const r = await confirm(d);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/retainer/);
  });
  it("part of the retainer isn't enough", async () => {
    expect((await confirm(deps({ signed: true, school: { retainerCents: 30000, retainerPaidCents: 10000 } }))).status).toBe(409);
  });
  it("signed + retainer paid (Stripe or QuickBooks) confirms", async () => {
    const d = deps({ signed: true, school: { retainerCents: 30000, retainerPaidCents: 30000 } });
    expect((await confirm(d)).status).toBe(200);
    expect(d.confirmed).toBe(true);
  });
  it("other events keep their own rules", async () => {
    expect((await confirm(deps({ school: null }))).status).toBe(200);
  });
});

describe("QuickBooks invoice links", () => {
  it("status follows what's paid and the due date", () => {
    const today = new Date("2026-12-10T12:00:00");
    expect(invoiceStatus({ total_cents: 30000, paid_cents: 0, due_date: "2026-12-20" }, today)).toBe("unpaid");
    expect(invoiceStatus({ total_cents: 30000, paid_cents: 10000, due_date: "2026-12-20" }, today)).toBe("partially_paid");
    expect(invoiceStatus({ total_cents: 30000, paid_cents: 30000, due_date: "2026-12-01" }, today)).toBe("paid");
    expect(invoiceStatus({ total_cents: 30000, paid_cents: 0, due_date: "2026-12-01" }, today)).toBe("overdue");
  });
  it("only QuickBooks pay links, real numbers and paid ≤ total", () => {
    expect(validateInvoice({ invoiceNumber: "1042", totalCents: 30000, payUrl: "https://evil.example.com/pay" })).toMatch(/QuickBooks link/);
    expect(validateInvoice({ invoiceNumber: "1042", totalCents: 30000, paidCents: 40000 })).toMatch(/more than the total/);
    expect(validateInvoice({ invoiceNumber: "", totalCents: 30000 })).toMatch(/invoice number/);
    expect(validateInvoice({ invoiceNumber: "TEST-1042", totalCents: 30000, payUrl: "https://connect.intuit.com/portal/app/CommerceNetwork/view/scs-v1-x" })).toBeNull();
  });
  it("retainer paid counts retainer invoices; balances include QuickBooks payments", () => {
    expect(quickBooksRetainerPaidCents([{ purpose: "retainer", paid_cents: 30000 }, { purpose: "balance", paid_cents: 5000 }])).toBe(30000);
    expect(withQuickBooksPaid({ totalDueCents: 105000, paidCents: 0, balanceCents: 105000 }, [{ paid_cents: 30000 }])).toMatchObject({ paidCents: 30000, balanceCents: 75000, quickBooksPaidCents: 30000 });
  });
});

describe("who owes the next reply", () => {
  it("follows the last message", () => {
    expect(conversationOwes(null).owes).toBeNull();
    expect(conversationOwes({ direction: "inbound", created_at: "x", from_name: "Avery Advisor" }).owes).toBe("dcdjs");
    expect(conversationOwes({ direction: "outbound", created_at: "x", from_name: "Digital Crate DJs" }).owes).toBe("client");
  });
});
