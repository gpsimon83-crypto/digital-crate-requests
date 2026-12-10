import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeEmailStyle, type EmailStyle } from "@/lib/email-style";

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
