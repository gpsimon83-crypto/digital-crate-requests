/**
 * The look of CRM emails (Communications → Settings → Email look). Pure:
 * used by the senders, the Preview & Send window and the settings preview,
 * so what you preview is exactly what's sent.
 */
export interface EmailStyle {
  /** Show the logo at the top. */
  showLogo: boolean;
  /** Logo image (an absolute https URL, or a site path like /brand/…). */
  logoUrl: string;
  /** Band behind the logo. */
  headerColor: string;
  /** Links and buttons. */
  accentColor: string;
  /** Text on buttons. */
  buttonTextColor: string;
  /** Page behind the email card. */
  pageColor: string;
  /** A link on its own line becomes a button. */
  linkButtons: boolean;
  /** Small line at the very bottom (optional). */
  footer: string;
  /** Use each project's page colors (its portal theme) for emails about that project. */
  matchProjectTheme: boolean;
  /** Links in the text (defaults to the accent color). */
  linkColor?: string;
}

/** Email colors for each portal theme, taken from the theme's own page colors. */
export const THEME_EMAIL_COLORS: Record<string, Pick<EmailStyle, "headerColor" | "accentColor" | "buttonTextColor" | "pageColor" | "logoUrl"> & { linkColor: string }> = {
  // Emails stay light to read: the website's black header and copper buttons, links in a darker copper.
  "digital-crate": { headerColor: "#070707", accentColor: "#B8763C", buttonTextColor: "#070707", pageColor: "#F5F0E8", linkColor: "#8A5224", logoUrl: "/brand/wing-logo-white.png" },
  "ink-brass": { headerColor: "#1B1D22", accentColor: "#8A5A1C", buttonTextColor: "#FFFFFF", pageColor: "#F4F0E7", linkColor: "#8A5A1C", logoUrl: "/brand/wing-logo-gold.png" },
  "indigo-apricot": { headerColor: "#2E2580", accentColor: "#3B2F8F", buttonTextColor: "#FFFFFF", pageColor: "#F3F2FA", linkColor: "#3B2F8F", logoUrl: "/brand/wing-logo-white.png" },
  "pine-copper": { headerColor: "#1F3A2E", accentColor: "#A95A2B", buttonTextColor: "#FFFFFF", pageColor: "#F2F0EA", linkColor: "#A95A2B", logoUrl: "/brand/wing-logo-white.png" },
  // The theme's lime is unreadable as text on white: buttons keep it, links use a deep green.
  "slate-lime": { headerColor: "#161C25", accentColor: "#C8F03C", buttonTextColor: "#10140A", pageColor: "#0D1117", linkColor: "#3F6212", logoUrl: "/brand/wing-logo-white.png" },
  "plum-champagne": { headerColor: "#5E1A3D", accentColor: "#6E1F47", buttonTextColor: "#FFFFFF", pageColor: "#FBF4F1", linkColor: "#6E1F47", logoUrl: "/brand/wing-logo-white.png" }
};

/** The office look with a project's theme colors laid over it (logo choice, footer and buttons stay the office's). */
export function styleForTheme(base: EmailStyle, themeId: string | null | undefined): EmailStyle {
  const t = themeId ? THEME_EMAIL_COLORS[themeId] : undefined;
  if (!t || !base.matchProjectTheme) return base;
  const builtInLogo = ["/brand/wing-logo-gold.png", "/brand/wing-logo-white.png", "/brand/wing-logo-black.png"].includes(base.logoUrl);
  return { ...base, ...t, logoUrl: builtInLogo ? t.logoUrl : base.logoUrl };
}

export const DEFAULT_EMAIL_STYLE: EmailStyle = {
  showLogo: true,
  logoUrl: "/brand/wing-logo-gold.png",
  headerColor: "#0F0E0C",
  accentColor: "#A6763A",
  buttonTextColor: "#FFFFFF",
  pageColor: "#F4EFE7",
  linkButtons: true,
  footer: "Digital Crate DJs · Wisconsin & Beyond",
  matchProjectTheme: true
};

const HEX = /^#[0-9a-f]{6}$/i;
export function normalizeEmailStyle(raw: unknown): EmailStyle {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof EmailStyle, unknown>>;
  const color = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim() : d);
  const logo = typeof r.logoUrl === "string" && (/^https:\/\//.test(r.logoUrl) || /^\/[\w./-]+$/.test(r.logoUrl)) ? r.logoUrl.slice(0, 500) : DEFAULT_EMAIL_STYLE.logoUrl;
  return {
    showLogo: typeof r.showLogo === "boolean" ? r.showLogo : DEFAULT_EMAIL_STYLE.showLogo,
    logoUrl: logo,
    headerColor: color(r.headerColor, DEFAULT_EMAIL_STYLE.headerColor),
    accentColor: color(r.accentColor, DEFAULT_EMAIL_STYLE.accentColor),
    buttonTextColor: color(r.buttonTextColor, DEFAULT_EMAIL_STYLE.buttonTextColor),
    pageColor: color(r.pageColor, DEFAULT_EMAIL_STYLE.pageColor),
    linkButtons: typeof r.linkButtons === "boolean" ? r.linkButtons : DEFAULT_EMAIL_STYLE.linkButtons,
    footer: typeof r.footer === "string" ? r.footer.slice(0, 200) : DEFAULT_EMAIL_STYLE.footer,
    matchProjectTheme: typeof r.matchProjectTheme === "boolean" ? r.matchProjectTheme : DEFAULT_EMAIL_STYLE.matchProjectTheme,
    ...(typeof r.linkColor === "string" && HEX.test(r.linkColor) ? { linkColor: r.linkColor } : {})
  };
}
