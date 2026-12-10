/**
 * Email templates that come with the app, so they're in "Use a template…"
 * on every project without any setup. A Library template with the same
 * title replaces the built-in one (that's how you change the wording).
 * Tokens fill in per project (see merge-fields.ts).
 */
export interface BuiltinEmailTemplate {
  id: string;
  title: string;
  subject: string;
  body: string;
}

export const BUILTIN_EMAIL_TEMPLATES: BuiltinEmailTemplate[] = [
  {
    id: "builtin:portal-access",
    title: "Portal Access: Sign In to Your Portal",
    subject: "Your Digital Crate DJs client portal",
    body: `Hi {{client_first_name}},

Your client portal for {{event_type}} on {{event_date}} is ready. It's where everything for your event lives in one place.

[Open your portal]({{portal_link}})

First time signing in? [Create your portal account]({{portal_signup_link}}) using this email address (the one we have on file). Already have an account? Just sign in.

In your portal you can:
- Follow your booking step by step and see what locks in your date
- Review and sign your contract and pay securely
- Plan your music, do-not-play list and timeline
- Message us and your DJ

When you sign in, tap "Take the tour" for a one-minute walkthrough.

Questions? Just reply to this email.

{{company_name}}`
  },
  {
    id: "builtin:portal-invite",
    title: "Portal Invite: Your Package Options",
    subject: "Your Digital Crate DJs portal and package options",
    body: `Hi {{client_first_name}},

Thank you for reaching out about {{event_type}} on {{event_date}}! We've set up your own client portal, where everything for your event lives in one place.

[See your package options]({{package_link}})
Pick the one that fits and request it. We'll confirm availability for your date and send your quote.

[Open your portal]({{portal_link}})
Follow your booking step by step, sign your contract, pay securely, plan your music and timeline, and message us, all in one place.

First time signing in? [Create your portal account]({{portal_signup_link}}) using this email address.

Your date is locked in once your contract is signed and your deposit is paid. Popular dates book up early, so we recommend not waiting too long.

When you sign in, tap "Take the tour" for a one-minute walkthrough.

Questions? Just reply to this email.

{{company_name}}`
  }
];

/** Built-ins first (unless the Library has one with the same title), then the Library's own. */
export function withBuiltinTemplates<T extends { id: string; title: string; subject: string | null; body: string | null }>(library: T[]): (T | BuiltinEmailTemplate)[] {
  const titles = new Set(library.map((t) => t.title.trim().toLowerCase()));
  const builtins = BUILTIN_EMAIL_TEMPLATES.filter((b) => !titles.has(b.title.toLowerCase()));
  const libFirst = BUILTIN_EMAIL_TEMPLATES.map((b) => library.find((t) => t.title.trim().toLowerCase() === b.title.toLowerCase())).filter((t): t is T => !!t);
  const rest = library.filter((t) => !libFirst.includes(t));
  return [...builtins, ...libFirst, ...rest];
}
