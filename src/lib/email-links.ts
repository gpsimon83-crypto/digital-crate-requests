/**
 * Links in emails read as a name ("Your portal"), not as the web address.
 * Every email is written as text; this turns that text into the HTML part,
 * where each address becomes a link with a name that says where it goes.
 * Ways to name a link in any email or template:
 *   [Your portal](https://…)            the name in brackets
 *   Open your portal: https://…          the words before the address
 *   https://… on its own                 a name worked out from the address
 * The plain-text part (for email apps that can't show HTML) keeps the
 * address, since there's no other way to follow it there.
 */

/** A name for where a link goes, from the address. */
export function linkName(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "Open link";
  }
  const p = u.pathname.replace(/\/+$/, "");
  const tab = u.searchParams.get("tab");
  const host = u.hostname.replace(/^www\./, "");

  if (/(^|\.)(g\.page|theknot\.com|weddingwire\.com|yelp\.com)$/.test(host) || (/google\./.test(host) && /review|maps|place/.test(u.href)) || (/facebook\.com$/.test(host) && /review/.test(p))) return "Leave a review";
  if (u.protocol === "mailto:") return u.pathname;

  // Client portal
  if (/^\/portal\/events\/[^/]+\/package$/.test(p)) return "See your package options";
  if (/^\/portal\/events\/[^/]+\/pay$/.test(p)) return "Make a payment";
  if (/^\/portal\/events\/[^/]+\/(sign|contract)/.test(p)) return "Review & sign your contract";
  if (/^\/portal\/events\/[^/]+\/(questionnaire|forms?)/.test(p)) return "Fill out your planning form";
  if (/^\/portal\/events\/[^/]+$/.test(p)) {
    switch (tab) {
      case "billing":
      case "contracts":
      case "payments":
        return "Your contract & payments";
      case "music":
      case "songs":
        return "Your music plan";
      case "planner":
        return "Your event planner";
      case "files":
      case "conversations":
      case "documents":
        return "Your messages & files";
      case "forms":
        return "Your planning forms";
      default:
        return "Your event portal";
    }
  }
  if (p === "/portal/signup") return "Create your portal account";
  if (p === "/portal/login") return "Sign in to your portal";
  if (p.startsWith("/portal")) return "Your portal";

  // Accounts
  if (/^\/auth\/(reset|update)/.test(p) || /reset-password/.test(p)) return "Reset your password";
  if (/^\/auth\/(confirm|callback|verify)/.test(p)) return "Confirm your email";
  if (/^\/auth\/forgot/.test(p)) return "Reset your password";

  // Guests, venues, scheduling
  if (/^\/r\/[^/]+/.test(p)) return "Request a song";
  if (p.startsWith("/venue")) return "Your venue portal";
  if (p.startsWith("/schedule")) return "Book a time to talk";
  if (/^\/(f|flyer|flyers)\//.test(p)) return "See the flyer";

  // DJs and the office
  if (/^\/dj-dashboard\/projects\/[^/]+/.test(p)) return "Open the project";
  if (/^\/dj-dashboard\/(offers|availability)/.test(p)) return p.includes("offers") ? "View the offer" : "Update your availability";
  if (/^\/dj-dashboard\/(login|signup)/.test(p)) return "Sign in to your DJ dashboard";
  if (p.startsWith("/dj-dashboard")) return "Open your DJ dashboard";
  if (/^\/admin\/events\/[^/]+/.test(p)) return "Open the project";
  if (/^\/admin\/leads/.test(p)) return "Open the lead";
  if (p.startsWith("/admin")) return "Open in the CRM";
  if (/\/members/.test(p)) return "DJ members area";

  if (/digitalcratedjs\.com$|cratesdjs\.com$/.test(host)) return p ? "Visit our website" : "Digital Crate DJs website";
  return host ? `Visit ${host}` : "Open link";
}

// One web address (stops before trailing punctuation like a full stop).
const URL_RE = /https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/;
// Labels too vague to be the link ("Click here", "Answer here", "Link"): the link's own name is used instead.
const GENERIC = /^(link|url|open|visit|go|link below)$|(^|\s)(here|below|this link)$/i;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const a = (href: string, label: string) => `<a href="${esc(href)}" style="color:#A6763A;font-weight:600;text-decoration:underline;">${esc(label)}</a>`;

export type LinkSegment = { text: string } | { href: string; label: string };

/** One line of text split into plain text and named links (the same naming the email uses). */
export function linkSegments(line: string): { bullet: boolean; parts: LinkSegment[] } {
  // "Open your portal: https://…" (the whole line is a label then an address)
  const labelled = line.match(/^\s*([^:\n]{2,60}?)\s*[:\-–]\s*(https?:\/\/\S+)\s*$/);
  if (labelled && !URL_RE.test(labelled[1])) {
    const label = labelled[1].replace(/^[-•*]\s*/, "").trim();
    return { bullet: /^\s*[-•*]\s*/.test(labelled[1]), parts: [{ href: labelled[2], label: GENERIC.test(label) ? linkName(labelled[2]) : label }] };
  }
  // [Name](address) and bare addresses
  const parts: LinkSegment[] = [];
  let rest = line;
  const md = /\[([^\]]{1,80})\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/;
  while (rest) {
    const m = rest.match(md);
    const u = rest.match(URL_RE);
    const mi = m?.index ?? Infinity;
    const ui = u?.index ?? Infinity;
    if (mi === Infinity && ui === Infinity) {
      parts.push({ text: rest });
      break;
    }
    if (mi <= ui && m) {
      if (mi > 0) parts.push({ text: rest.slice(0, mi) });
      parts.push({ href: m[2], label: m[1] });
      rest = rest.slice(mi + m[0].length);
    } else if (u) {
      if (ui > 0) parts.push({ text: rest.slice(0, ui) });
      parts.push({ href: u[0], label: linkName(u[0]) });
      rest = rest.slice(ui + u[0].length);
    }
  }
  return { bullet: false, parts };
}

/** One line of text → HTML, with every address shown as a named link. */
function lineToHtml(line: string): string {
  const { bullet, parts } = linkSegments(line);
  return (bullet ? "• " : "") + parts.map((p) => ("href" in p ? a(p.href, p.label) : esc(p.text))).join("");
}

/** The HTML part of an email written as text. */
export function emailHtmlFromText(text: string): string {
  const paragraphs = stripEmptyLinks(text).replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;">${p.split("\n").map(lineToHtml).join("<br>")}</p>`).join("\n");
  return `<!DOCTYPE html><html><body style="margin:0;padding:16px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#2B2622;"><div style="max-width:620px;">${body}</div></body></html>`;
}

/** The plain-text part: [Name](address) becomes "Name: address" so it still works without HTML. */
export function emailTextFromText(text: string): string {
  return stripEmptyLinks(text).replace(/\[([^\]]{1,80})\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_m, label: string, url: string) => `${label}: ${url}`);
}

/** [Name]() or [Name]({{token}}) left unfilled → just the name. */
function stripEmptyLinks(text: string): string {
  return text.replace(/\[([^\]]{1,80})\]\((\s*|\{\{[a-z_]+\}\})\)/g, "$1");
}
