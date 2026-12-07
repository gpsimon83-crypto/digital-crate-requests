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
