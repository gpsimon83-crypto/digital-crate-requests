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
