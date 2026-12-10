import type { SupabaseClient } from "@supabase/supabase-js";
import { BUILTIN_EMAIL_TEMPLATES } from "@/lib/builtin-email-templates";
import { sanitizeDesign, type EmailDesign } from "@/lib/comm/blocks";
import { safeUrl } from "@/lib/comm/render";

/** A template for the project compose box (subject/body with {{tokens}} filled in per project). */
export interface ComposeTemplate {
  id: string;
  title: string;
  subject: string;
  body: string;
  source: "builtin" | "communications" | "library";
  /** DJs can use it (admins always can). */
  djCanUse: boolean;
}

/** Communications fill-ins → the project compose box's names, so they fill in per project. */
const COMM_TO_COMPOSE: Record<string, string> = {
  first_name: "client_first_name",
  full_name: "client_full_name",
  last_name: "client_full_name",
  company_name: "company_name",
  event_type: "event_type",
  event_date: "event_date",
  event_time: "event_time",
  venue_name: "venue_name",
  dj_name: "dj_name",
  portal_link: "portal_link",
  review_link: "review_link",
  balance_due: "balance_due"
};
const toCompose = (s: string) => s.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, t: string) => `{{${COMM_TO_COMPOSE[t] ?? t}}}`);

/** A link kept as written when it's a fill-in ({{portal_link}}), else only a safe web address. */
const link = (raw: string) => {
  const v = raw.trim();
  return /^\{\{\s*[a-z_]+\s*\}\}$/.test(v) ? toCompose(v) : safeUrl(v);
};

/** A Communications design as the plain-text email the compose box sends. */
export function designToText(design: EmailDesign): string {
  const plain = (s: string) =>
    toCompose(s)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => `${label} (${link(url) || url})`)
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .trim();
  const out: string[] = [];
  for (const b of design.blocks) {
    // Headings keep their case: uppercasing would break a fill-in inside them ({{venue_name}} → {{VENUE_NAME}}).
    if (b.type === "heading") out.push(plain(b.text));
    else if (b.type === "text" || b.type === "footer") out.push(plain(b.text));
    else if (b.type === "button") {
      const href = link(b.url);
      if (href) out.push(`${plain(b.label)}: ${href}`);
    } else if (b.type === "image") {
      const href = link(b.link);
      if (href && b.alt) out.push(`${b.alt}: ${href}`);
    } else if (b.type === "social") {
      const links = [b.instagram, b.facebook, b.tiktok, b.youtube, b.website].map(safeUrl).filter(Boolean);
      if (links.length) out.push(links.join("\n"));
    }
  }
  return out.filter(Boolean).join("\n\n");
}

/** Communications audiences that make sense for an email to a client. */
const CLIENT_AUDIENCES = ["client", "personal"];

/**
 * Templates for one person's compose box: ready-made ones, Communications
 * templates (as plain text) and Library templates. DJs get only those an
 * admin has allowed. Never throws; a source that can't load is skipped.
 */
export async function composeTemplatesFor(db: SupabaseClient, isAdmin: boolean): Promise<ComposeTemplate[]> {
  const out: ComposeTemplate[] = [];

  // Library (a Library copy with a ready-made template's title replaces it).
  let library: ComposeTemplate[] = [];
  {
    let r = await db.from("library_items").select("id, title, subject, body, dj_can_use").eq("category", "email_template").order("created_at", { ascending: false });
    if (r.error) r = (await db.from("library_items").select("id, title, subject, body").eq("category", "email_template").order("created_at", { ascending: false })) as typeof r;
    if (!r.error)
      library = (r.data ?? []).map((i) => ({
        id: `library:${i.id}`,
        title: i.title as string,
        subject: (i.subject as string | null) ?? "",
        body: (i.body as string | null) ?? "",
        source: "library" as const,
        djCanUse: (i as { dj_can_use?: boolean }).dj_can_use !== false
      }));
  }
  const libTitles = new Set(library.map((t) => t.title.trim().toLowerCase()));
  for (const b of BUILTIN_EMAIL_TEMPLATES) if (!libTitles.has(b.title.toLowerCase())) out.push({ ...b, source: "builtin", djCanUse: true });

  // Communications
  {
    let r = await db.from("comm_email_designs").select("id, name, audience, subject, preheader, theme, blocks, dj_can_use").is("archived_at", null).in("audience", CLIENT_AUDIENCES).order("name");
    const ready = !r.error;
    if (r.error) r = (await db.from("comm_email_designs").select("id, name, audience, subject, preheader, theme, blocks").is("archived_at", null).in("audience", CLIENT_AUDIENCES).order("name")) as typeof r;
    if (!r.error)
      for (const d of r.data ?? []) {
        const design = sanitizeDesign(d);
        out.push({
          id: `comm:${d.id}`,
          title: design.name,
          subject: toCompose(design.subject),
          body: designToText(design),
          source: "communications",
          djCanUse: ready && (d as { dj_can_use?: boolean }).dj_can_use === true
        });
      }
  }

  out.push(...library);
  return isAdmin ? out : out.filter((t) => t.djCanUse);
}
