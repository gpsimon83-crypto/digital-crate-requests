import { describe, expect, it } from "vitest";
import { fillMissingContact } from "@/lib/data/inquiries";

function fakeDb() {
  const updates: Record<string, unknown>[] = [];
  return {
    updates,
    db: { from: () => ({ update: (p: Record<string, unknown>) => (updates.push(p), { eq: async () => ({ error: null }) }) }) } as never
  };
}

describe("a repeat inquiry from a client already on file", () => {
  it("fills in a phone number and last name that were missing", async () => {
    const f = fakeDb();
    await fillMissingContact(f.db, { id: "c1", first_name: "Jordan", last_name: null, phone: null }, { name: "Jordan Lee", phone: " 312-555-0100 " });
    expect(f.updates).toEqual([{ phone: "312-555-0100", last_name: "Lee" }]);
  });
  it("never overwrites what's already there", async () => {
    const f = fakeDb();
    await fillMissingContact(f.db, { id: "c1", first_name: "Jo", last_name: "Lee", phone: "312-555-0199" }, { name: "Jordan Lee", phone: "312-555-0100" });
    expect(f.updates).toEqual([]);
  });
});

describe("a phone number is required", async () => {
  const { inquirySchema, consultationSchema } = await import("@/lib/security/inquiry-validation");
  const { phoneProblem } = await import("@/lib/phone");
  const NOW = new Date("2026-12-07T18:00:00Z");
  const base = { name: "Ozaukee High School", email: "office@example.org", eventDate: "2027-04-10", eventType: "School Dance" };
  it("on the website booking form and the scheduler", () => {
    const r = inquirySchema(NOW).safeParse(base);
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/phone number/);
    expect(inquirySchema(NOW).safeParse({ ...base, phone: "262-555-0100" }).success).toBe(true);
    expect(consultationSchema(NOW).safeParse({ name: "A B", email: "a@b.co", date: "2026-12-14", time: "10:00" }).success).toBe(false);
  });
  it("for contacts added or edited in the CRM", () => {
    expect(phoneProblem("")).toMatch(/required/);
    expect(phoneProblem("  ")).toMatch(/required/);
    expect(phoneProblem("555-01")).toMatch(/check/);
    expect(phoneProblem("(262) 555-0100")).toBeNull();
  });
});
