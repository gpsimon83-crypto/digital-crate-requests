import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeEmailStyle, styleForTheme, type EmailStyle } from "@/lib/email-style";
import { resolvePortalTheme } from "@/lib/portal-themes";

let cache: { at: number; style: EmailStyle } | null = null;

/** The office's email look (Communications → Settings). Cached for a minute; built-in look if not set or before migration 0079. */
export async function getEmailStyle(): Promise<EmailStyle> {
  if (cache && Date.now() - cache.at < 60_000) return cache.style;
  let style = normalizeEmailStyle(null);
  try {
    const { data, error } = await createAdminClient().from("platform_settings").select("email_style").eq("id", true).maybeSingle();
    if (!error) style = normalizeEmailStyle((data as { email_style?: unknown } | null)?.email_style);
  } catch {
    // built-in look
  }
  cache = { at: Date.now(), style };
  return style;
}

export function clearEmailStyleCache() {
  cache = null;
}

/** The project's portal theme id (its own pick, else its category's), or null. */
export async function projectThemeId(eventId: string): Promise<string | null> {
  try {
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("event_category, portal_hero_settings").eq("id", eventId).maybeSingle();
    if (!ev) return null;
    const { data: ps } = await db.from("platform_settings").select("portal_theme_by_category").eq("id", true).maybeSingle();
    return resolvePortalTheme(ev.event_category, (ev.portal_hero_settings as { portalTheme?: unknown } | null)?.portalTheme, (ps as { portal_theme_by_category?: Record<string, unknown> } | null)?.portal_theme_by_category ?? null);
  } catch {
    return null;
  }
}

/** The look for an email about this project: the office look in the project's page colors. */
export async function getEmailStyleFor(eventId?: string | null): Promise<EmailStyle> {
  const base = await getEmailStyle();
  if (!eventId) return base;
  return styleForTheme(base, await projectThemeId(eventId));
}
