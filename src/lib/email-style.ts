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
}

export const DEFAULT_EMAIL_STYLE: EmailStyle = {
  showLogo: true,
  logoUrl: "/brand/wing-logo-gold.png",
  headerColor: "#0F0E0C",
  accentColor: "#A6763A",
  buttonTextColor: "#FFFFFF",
  pageColor: "#F4EFE7",
  linkButtons: true,
  footer: "Digital Crate DJs · Wisconsin & Beyond"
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
    footer: typeof r.footer === "string" ? r.footer.slice(0, 200) : DEFAULT_EMAIL_STYLE.footer
  };
}
