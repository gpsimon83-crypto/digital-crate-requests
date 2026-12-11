import { DEFAULT_EMAIL_STYLE, type EmailStyle } from "@/lib/email-style";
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
  if (/^\/r\/[^/]+/.test(p) || p.startsWith("/dance")) return "Request a song";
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

/**
 * "See your package options:" with the address alone on the next line reads
 * as one link named by that line. Applied before showing or sending.
 */
export function joinLabelledLinks(text: string): string {
  return text.replace(/^([^\n:]{2,60}?):[ \t]*\n[ \t]*(https?:\/\/\S+)[ \t]*$/gm, (_m, label: string, url: string) => (/https?:\/\//.test(label) ? _m : `[${label.trim()}](${url})`));
}

/** The HTML part of an email written as text, in the office's email look. */
export function emailHtmlFromText(text: string, style: EmailStyle = DEFAULT_EMAIL_STYLE, origin = "https://www.cratesdjs.com"): string {
  const st = style;
  const link = (href: string, label: string) => `<a href="${esc(href)}" style="color:${st.linkColor ?? st.accentColor};font-weight:600;text-decoration:underline;">${esc(label)}</a>`;
  const button = (href: string, label: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 16px;"><tr><td style="border-radius:999px;background:${st.accentColor};"><a href="${esc(href)}" style="display:inline-block;padding:11px 22px;font-weight:700;font-size:15px;color:${st.buttonTextColor};text-decoration:none;border-radius:999px;">${esc(label)}</a></td></tr></table>`;
  const paragraphs = joinLabelledLinks(stripEmptyLinks(text)).replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const body = paragraphs
    .map((p) => {
      const lines = p.split("\n").map((line) => {
        const { bullet, parts } = linkSegments(line);
        // A link alone on its line becomes a button (when that's turned on).
        if (st.linkButtons && parts.length === 1 && "href" in parts[0]) return { block: true, html: button(parts[0].href, parts[0].label) };
        return { block: false, html: (bullet ? "• " : "") + parts.map((x) => ("href" in x ? link(x.href, x.label) : esc(x.text))).join("") };
      });
      let html = "";
      let open = false;
      for (const l of lines) {
        if (l.block) {
          if (open) {
            html += "</p>";
            open = false;
          }
          html += l.html;
        } else {
          html += open ? `<br>${l.html}` : `<p style="margin:0 0 14px;">${l.html}`;
          open = true;
        }
      }
      if (open) html += "</p>";
      return html;
    })
    .join("\n");
  const logo = st.showLogo && st.logoUrl ? (st.logoUrl.startsWith("/") ? origin + st.logoUrl : st.logoUrl) : null;
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:${st.pageColor};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${st.pageColor};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
${logo ? `<tr><td align="center" style="background:${st.headerColor};padding:22px 24px;"><img src="${esc(logo)}" alt="Digital Crate DJs" height="44" style="display:block;height:44px;width:auto;border:0;"></td></tr>` : ""}
<tr><td style="padding:28px 28px 12px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#2B2622;">${body}</td></tr>
</table>
${st.footer ? `<p style="margin:14px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#7A7064;">${esc(st.footer)}</p>` : ""}
</td></tr></table></body></html>`;
}

/** The plain-text part: [Name](address) becomes "Name: address" so it still works without HTML. */
export function emailTextFromText(text: string): string {
  return joinLabelledLinks(stripEmptyLinks(text)).replace(/\[([^\]]{1,80})\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_m, label: string, url: string) => `${label}: ${url}`);
}

/** [Name]() or [Name]({{token}}) left unfilled → just the name. */
function stripEmptyLinks(text: string): string {
  return text.replace(/\[([^\]]{1,80})\]\((\s*|\{\{[a-z_]+\}\})\)/g, "$1");
}
