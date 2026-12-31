/**
 * The members-area Availability Hub (digitalcratedjs.com), read and written
 * through its partner-key routes. Same shared secret as the venue-nights feed
 * (INQUIRY_PARTNER_SECRET here = DC_CRM_PARTNER_KEY in wp-config.php).
 * Nights are named by the feed's one-way code, so Google ids, titles,
 * locations and private availability notes never come here.
 */

const SITE = (process.env.WP_SITE_URL || "https://digitalcratedjs.com").replace(/\/+$/, "");

export interface HubMonth {
  month: string;
  timezone: string;
  roster: { wp_user_id: number; name: string; email: string }[];
  availability: { wp_user_id: number; day: string; status: "available" | "limited" | "unavailable"; start: string | null; end: string | null }[];
  submitted: number[];
  calendar_off: { day: string; name: string; wp_user_id: number | null; match: string }[];
  gigs: { id: string; date: string; starts_at: string | null; ends_at: string | null; all_day: boolean; state: "open" | "tagged" | "confirmed"; dj_name: string | null; dj_wp_user_id: number | null; dj_match: string }[];
}

export class HubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function headers() {
  const secret = process.env.INQUIRY_PARTNER_SECRET ?? "";
  if (secret.length < 32) throw new HubError("The members-area link isn't set up: INQUIRY_PARTNER_SECRET is missing.", 0);
  return { "x-dcdj-partner-key": secret, accept: "application/json", "content-type": "application/json", "user-agent": "CratesDJs-CRM/1.0 (+https://www.cratesdjs.com)" };
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  let res: Response;
  const started = Date.now();
  try {
    res = await fetch(`${SITE}${path}`, { ...init, headers: headers(), cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const secs = Math.round((Date.now() - started) / 1000);
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new HubError(timedOut ? `The members area didn't answer within ${secs} seconds.` : `Couldn't reach the members area (${err instanceof Error ? err.message : "network error"}).`, 0);
  }
  const body = (await res.json().catch(() => null)) as (T & { message?: string; code?: string }) | null;
  if (!res.ok) {
    const msg = body?.message || `The members area answered ${res.status}.`;
    if (res.status === 404 && body?.code === "rest_no_route") throw new HubError("The members area doesn't have the Monthly DJ Schedule update yet (upload the new Availability Hub files).", 404);
    throw new HubError(msg, res.status);
  }
  return body as T;
}

/** One month from the Hub: roster (stable account ids), availability (no notes), N/A posts, and every gig's state. */
export async function fetchHubMonth(month: string): Promise<HubMonth> {
  // Reading a month means two months of the shared calendar on the members area's side: allow it time.
  const m = await call<HubMonth>(`/wp-json/dcdj/v1/schedule-month?month=${encodeURIComponent(month)}`, {}, 50000);
  return {
    month: m.month,
    timezone: m.timezone || "America/Chicago",
    roster: (m.roster ?? []).filter((r) => Number(r.wp_user_id) > 0).map((r) => ({ wp_user_id: Number(r.wp_user_id), name: String(r.name ?? ""), email: String(r.email ?? "").toLowerCase() })),
    availability: (m.availability ?? []).filter((a) => ["available", "limited", "unavailable"].includes(a.status)),
    submitted: (m.submitted ?? []).map(Number),
    calendar_off: m.calendar_off ?? [],
    gigs: m.gigs ?? []
  };
}

/** Confirm a DJ on a night through the Hub's own confirm step. Never replaces a confirmed DJ. */
export async function hubConfirm(nightId: string, month: string, wpUserId: number): Promise<{ ok: boolean; dj_name: string; swapped?: boolean; unchanged?: boolean; warning?: string }> {
  return call(`/wp-json/dcdj/v1/schedule-confirm`, { method: "POST", body: JSON.stringify({ night_id: nightId, month, wp_user_id: wpUserId, replace: false }) });
}
