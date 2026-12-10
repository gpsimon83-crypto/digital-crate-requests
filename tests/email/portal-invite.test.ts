import { describe, expect, it } from "vitest";
import { fillMergeFields, packageLinkFor } from "@/lib/merge-fields";

describe("portal invite links", () => {
  it("school dances choose on Booking & Billing; other events in the package builder", () => {
    expect(packageLinkFor("https://www.cratesdjs.com", "e1", true)).toBe("https://www.cratesdjs.com/portal/events/e1?tab=billing");
    expect(packageLinkFor("https://www.cratesdjs.com", "e1", false)).toBe("https://www.cratesdjs.com/portal/events/e1/package");
  });
  it("fills the package, portal and sign-up links", () => {
    const out = fillMergeFields("{{package_link}} | {{portal_link}} | {{portal_signup_link}}", { packageLink: "P", portalLink: "L", signupLink: "S" });
    expect(out).toBe("P | L | S");
    // Without a package link, the portal link stands in.
    expect(fillMergeFields("{{package_link}}", { portalLink: "L" })).toBe("L");
  });
});

import { BUILTIN_EMAIL_TEMPLATES, withBuiltinTemplates } from "@/lib/builtin-email-templates";

describe("ready-made templates", () => {
  it("are offered even when the Library is empty", () => {
    expect(withBuiltinTemplates([]).map((t) => t.title)).toEqual(["Portal Access: Sign In to Your Portal", "Portal Invite: Your Package Options"]);
  });
  it("a Library copy with the same title replaces the built-in one", () => {
    const mine = { id: "lib1", title: "Portal Access: Sign In to Your Portal", subject: "Mine", body: "My words" };
    const other = { id: "lib2", title: "Thank you", subject: "Thanks", body: "…" };
    const out = withBuiltinTemplates([other, mine]);
    expect(out.map((t) => t.id)).toEqual(["builtin:portal-invite", "lib1", "lib2"]);
  });
  it("only use fill-ins the app knows", async () => {
    const { MERGE_TOKENS } = await import("@/lib/merge-fields");
    const known = new Set(MERGE_TOKENS.map((t) => t.token).concat("company_name"));
    for (const t of BUILTIN_EMAIL_TEMPLATES) for (const m of `${t.subject} ${t.body}`.matchAll(/\{\{(\w+)\}\}/g)) expect(known.has(m[1])).toBe(true);
  });
});
