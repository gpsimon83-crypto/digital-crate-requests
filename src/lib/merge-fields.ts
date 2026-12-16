// Auto-fill tokens for email templates — {{double_curly}} so they're
// visually distinct from the [square-bracket] placeholders templates use
// for things we don't have real data for yet (phone number, package name,
// due date, review link, etc.), which are left untouched on purpose so
// whoever's sending notices and fills them in by hand.
export interface MergeContext {
  clientFirstName?: string;
  clientFullName?: string;
  eventType?: string;
  eventDate?: string;
  eventTime?: string;
  eventEndTime?: string;
  venueName?: string;
  guestCount?: string;
  djName?: string;
  totalAmount?: string;
  depositAmount?: string;
  balanceDue?: string;
  portalLink?: string;
  /** Where the client picks a package: the package builder, or a school dance's Booking & Billing tab. */
  packageLink?: string;
  /** First time in the portal: create an account with the email on file. */
  signupLink?: string;
  schedulerLink?: string;
  eventCode?: string;
  reviewLink?: string;
  eventTitle?: string;
  // From the project's invoice (agreements): what the client is buying and when it's paid.
  invoiceNumber?: string;
  packageName?: string;
  packageHours?: string;
  packageIncludes?: string;
  addonsList?: string;
  lineItems?: string;
  invoiceTotal?: string;
  depositDue?: string;
  balanceAmount?: string;
  balanceDueDate?: string;
  balanceDueTerms?: string;
}

export const COMPANY_NAME = "Digital Crate DJs";

export const MERGE_TOKENS: { token: string; label: string }[] = [
  { token: "client_first_name", label: "Client first name" },
  { token: "client_full_name", label: "Client full name" },
  { token: "event_type", label: "Event type" },
  { token: "event_date", label: "Event date" },
  { token: "event_time", label: "Start time" },
  { token: "event_end_time", label: "End time" },
  { token: "venue_name", label: "Venue" },
  { token: "guest_count", label: "Guest count" },
  { token: "dj_name", label: "DJ name" },
  { token: "company_name", label: "Company name" },
  { token: "total_amount", label: "Total amount" },
  { token: "deposit_amount", label: "Deposit amount" },
  { token: "balance_due", label: "Balance due" },
  { token: "portal_link", label: "Client portal link" },
  { token: "package_link", label: "Package options link (in the portal)" },
  { token: "portal_signup_link", label: "Create portal account link" },
  { token: "scheduler_link", label: "Booking/scheduler link" },
  { token: "event_code", label: "Event code" },
  { token: "review_link", label: "Review link (Google/The Knot/etc.)" },
  { token: "event_title", label: "Event name" },
  { token: "invoice_number", label: "Invoice number (agreements)" },
  { token: "package_name", label: "Package name (agreements)" },
  { token: "package_hours", label: "Package hours (agreements)" },
  { token: "package_includes", label: "What the package includes, one per line (agreements)" },
  { token: "addons_list", label: "Add-ons with prices, one per line (agreements)" },
  { token: "line_items", label: "Price lines and total, from the invoice (agreements)" },
  { token: "deposit_due", label: "Deposit and when it's due (agreements)" },
  { token: "balance_amount", label: "Balance after the deposit (agreements)" },
  { token: "balance_due_date", label: "Balance due date (agreements)" },
  { token: "balance_due_terms", label: "Balance due rule, e.g. 14 days before the event (agreements)" }
];

/** Tokens only agreements fill in (from the invoice). Listed so the template editor can offer them. */
export const AGREEMENT_TOKENS = MERGE_TOKENS.filter((t) => t.label.endsWith("(agreements)") || t.token === "event_title");

/** The portal page where this event's client chooses a package. */
export function packageLinkFor(origin: string, eventId: string, school: boolean): string {
  return school ? `${origin}/portal/events/${eventId}?tab=billing` : `${origin}/portal/events/${eventId}/package`;
}

export function fillMergeFields(text: string, ctx: MergeContext): string {
  const values: Record<string, string> = {
    client_first_name: ctx.clientFirstName || "there",
    client_full_name: ctx.clientFullName || "",
    event_type: ctx.eventType || "your event",
    event_date: ctx.eventDate || "TBD",
    event_time: ctx.eventTime || "TBD",
    event_end_time: ctx.eventEndTime || "TBD",
    venue_name: ctx.venueName || "TBD",
    guest_count: ctx.guestCount || "TBD",
    dj_name: ctx.djName || "Your DJ",
    company_name: COMPANY_NAME,
    total_amount: ctx.totalAmount || "TBD",
    deposit_amount: ctx.depositAmount || "TBD",
    balance_due: ctx.balanceDue || "$0",
    portal_link: ctx.portalLink || "",
    package_link: ctx.packageLink || ctx.portalLink || "",
    // Every screen that knows the portal link knows the site, so the sign-up link is never left blank.
    portal_signup_link: ctx.signupLink || signupFrom(ctx.portalLink),
    scheduler_link: ctx.schedulerLink || "",
    event_code: ctx.eventCode || "",
    review_link: ctx.reviewLink || "",
    event_title: ctx.eventTitle || "your event",
    invoice_number: ctx.invoiceNumber || "TBD",
    package_name: ctx.packageName || "TBD",
    package_hours: ctx.packageHours || "TBD",
    package_includes: ctx.packageIncludes || "TBD",
    addons_list: ctx.addonsList || "None",
    line_items: ctx.lineItems || "TBD",
    deposit_due: ctx.depositDue || "TBD",
    balance_amount: ctx.balanceAmount || "TBD",
    balance_due_date: ctx.balanceDueDate || "TBD",
    balance_due_terms: ctx.balanceDueTerms || "TBD"
  };

  let result = text;
  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{{${key}}}`, value);
  }
  return tidyLinks(result);
}

function signupFrom(portalLink?: string): string {
  if (!portalLink) return "";
  try {
    return `${new URL(portalLink).origin}/portal/signup`;
  } catch {
    return "";
  }
}

/**
 * A named link whose address couldn't be filled in ([Name]() or [Name]({{token}}))
 * becomes just its name, so an email never shows link markup.
 */
export function tidyLinks(text: string): string {
  return text.replace(/\[([^\]]{1,80})\]\((\s*|\{\{[a-z_]+\}\})\)/g, "$1");
}
