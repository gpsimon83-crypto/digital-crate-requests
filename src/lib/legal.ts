/**
 * Business details used by the Privacy Policy, Terms and Accessibility
 * pages (here and, in matching wording, on digitalcratedjs.com via the
 * "DC Site Protection" WordPress plugin). Change them here, and change
 * LEGAL_UPDATED whenever the wording of a policy changes.
 *
 * These pages were drafted to match how the apps actually handle data.
 * They are not legal advice: have a lawyer review them.
 */
export const LEGAL = {
  business: "Digital Crate DJs",
  state: "Wisconsin",
  email: "bookings@digitalcratedjs.com",
  sites: ["cratesdjs.com", "digitalcratedjs.com"],
  updated: "November 29, 2026",
  /** Personal details from requests that never became bookings are removed after this many days (INQUIRY_RETENTION_DAYS). */
  inquiryDays: 90,
  /** Contracts, invoices and payment records are kept this long for tax and legal reasons. */
  recordsYears: 7
} as const;

export const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms" },
  { href: "/accessibility", label: "Accessibility" }
] as const;

/** Age in whole years on today's date for a YYYY-MM-DD birthday (guest profiles are 13+). */
export function ageOn(birthday: string, today = new Date()) {
  const [y, m, d] = birthday.split("-").map(Number);
  if (!y || !m || !d) return NaN;
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}
