import { describe, expect, it } from "vitest";
import { DEFAULT_EMAIL_STYLE, THEME_EMAIL_COLORS, normalizeEmailStyle, styleForTheme } from "@/lib/email-style";
import { PORTAL_THEMES } from "@/lib/portal-themes";
import { emailHtmlFromText } from "@/lib/email-links";

describe("emails in the project's page colors", () => {
  it("has email colors for every portal theme", () => {
    for (const t of PORTAL_THEMES) expect(THEME_EMAIL_COLORS[t.id], t.id).toBeTruthy();
  });

  it("uses the theme's colors when matching is on", () => {
    const s = styleForTheme(DEFAULT_EMAIL_STYLE, "indigo-apricot");
    expect(s.headerColor).toBe("#2E2580");
    expect(s.footer).toBe(DEFAULT_EMAIL_STYLE.footer);
    expect(emailHtmlFromText("Hi\n\nhttps://www.cratesdjs.com/portal/events/x", s)).toContain("#3B2F8F");
  });

  it("keeps the office look when matching is off, there's no project, or the theme is unknown", () => {
    const off = normalizeEmailStyle({ ...DEFAULT_EMAIL_STYLE, matchProjectTheme: false });
    expect(styleForTheme(off, "indigo-apricot")).toEqual(off);
    expect(styleForTheme(DEFAULT_EMAIL_STYLE, null)).toEqual(DEFAULT_EMAIL_STYLE);
    expect(styleForTheme(DEFAULT_EMAIL_STYLE, "nope")).toEqual(DEFAULT_EMAIL_STYLE);
  });

  it("keeps an uploaded logo but swaps the built-in wing to suit the band", () => {
    const custom = { ...DEFAULT_EMAIL_STYLE, logoUrl: "https://cdn.example.com/logo.png" };
    expect(styleForTheme(custom, "plum-champagne").logoUrl).toBe("https://cdn.example.com/logo.png");
    expect(styleForTheme(DEFAULT_EMAIL_STYLE, "plum-champagne").logoUrl).toBe("/brand/wing-logo-white.png");
  });

  it("matching is on unless the office turns it off", () => {
    expect(normalizeEmailStyle({}).matchProjectTheme).toBe(true);
  });
});
