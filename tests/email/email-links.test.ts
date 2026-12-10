import { describe, expect, it } from "vitest";
import { emailHtmlFromText, emailTextFromText, linkName } from "@/lib/email-links";

const O = "https://www.cratesdjs.com";
describe("links in emails read as names", () => {
  it("names a link by where it goes", () => {
    expect(linkName(`${O}/portal/events/abc`)).toBe("Your event portal");
    expect(linkName(`${O}/portal/events/abc/package`)).toBe("See your package options");
    expect(linkName(`${O}/portal/events/abc?tab=billing`)).toBe("Your contract & payments");
    expect(linkName(`${O}/portal/events/abc?tab=music`)).toBe("Your music plan");
    expect(linkName(`${O}/portal/signup`)).toBe("Create your portal account");
    expect(linkName(`${O}/portal`)).toBe("Your portal");
    expect(linkName(`${O}/r/WINTER-AB12`)).toBe("Request a song");
    expect(linkName(`${O}/dj-dashboard/projects/x`)).toBe("Open the project");
    expect(linkName(`${O}/admin/events/x`)).toBe("Open the project");
    expect(linkName("https://g.page/r/digital-crate-djs/review")).toBe("Leave a review");
    expect(linkName(`${O}/schedule`)).toBe("Book a time to talk");
  });
  it("no web address shows as the link text", () => {
    const html = emailHtmlFromText(
      `Hi Katie,\n\n[Your portal](${O}/portal/events/abc)\nOpen your portal: ${O}/portal/events/abc\nSee your package options:\n${O}/portal/events/abc/package\nAnswer here: ${O}/portal/signup\nVisit ${O}/r/CODE today.`
    );
    const shown = html.replace(/<a [^>]*>([^<]*)<\/a>/g, "[$1]").replace(/<[^>]+>/g, " ");
    expect(shown).not.toMatch(/https?:\/\//);
    expect(shown).toContain("[Your portal]");
    expect(shown).toContain("[Open your portal]");
    expect(shown).toContain("[See your package options]");
    expect(shown).toContain("[Create your portal account]"); // "here" is too vague, so the link's own name is used
    expect(shown).toContain("Visit [Request a song] today.");
    expect(html).toContain(`href="${O}/portal/events/abc/package"`);
  });
  it("text is escaped", () => {
    expect(emailHtmlFromText("<b>Hi</b> & bye")).toContain("&lt;b&gt;Hi&lt;/b&gt; &amp; bye");
  });
  it("the plain-text part keeps a working address", () => {
    expect(emailTextFromText(`[Your portal](${O}/portal)`)).toBe(`Your portal: ${O}/portal`);
  });
});

describe("the Portal Invite text from the screenshot", () => {
  const text = `Hi Katie,\n\nSee your package options:\n${O}/portal/events/36ee6c6c?tab=billing\nPick the one that fits and request it.\n\nYour portal:\n${O}/portal/events/36ee6c6c\nFollow your booking step by step.\n\nFirst time signing in? Create your account with this email address:\n${O}/portal/signup`;
  it("each label line and its address become one named link (a button)", () => {
    const html = emailHtmlFromText(text);
    const shown = html.replace(/<a [^>]*>([^<]*)<\/a>/g, "[$1]").replace(/<[^>]+>/g, " ");
    expect(shown).not.toMatch(/https?:\/\//);
    expect(shown).toContain("[See your package options]");
    expect(shown).toContain("[Your portal]");
    expect(shown).toContain("[Create your portal account]");
    expect(html).toContain(`href="${O}/portal/events/36ee6c6c?tab=billing"`);
  });
});
