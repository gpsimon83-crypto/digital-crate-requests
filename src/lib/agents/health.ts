/**
 * The agents' health check: run daily by cron and on demand from the Agents
 * page. Each problem is recorded as a run (so it shows on the Agents page)
 * and an error also alerts the owner and the schedule access list.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordRun } from "@/lib/agents/runs";
import { fetchHubMonth } from "@/lib/schedule/hub";
import { getConnection } from "@/lib/data/calendar-connection";
import { serviceAccountConfigured, serviceAccountEmail, serviceAccountToken } from "@/lib/google-service-account";
import { errorMessage } from "@/lib/error-message";

export type HealthCheck = { name: string; ok: boolean; detail: string };

export async function runHealthChecks(): Promise<HealthCheck[]> {
  const checks: HealthCheck[] = [];
  const db = createAdminClient();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);

  // 1. Members area: reachable, and how fast.
  let roster: { wp_user_id: number }[] = [];
  const t0 = Date.now();
  try {
    const hub = await fetchHubMonth(month);
    roster = hub.roster;
    const secs = Math.round((Date.now() - t0) / 1000);
    const detail = `Answered in ${secs}s: ${hub.roster.length} DJ accounts, ${hub.submitted.length} with availability marked, ${hub.gigs.length} calendar nights this month.`;
    const slow = secs > 30;
    checks.push({ name: "Members-area link", ok: !slow, detail: slow ? `${detail} That's slow: drafts may time out.` : detail });
    await recordRun("hub_link", slow ? "warning" : "ok", `Health check: ${detail}`);
  } catch (err) {
    checks.push({ name: "Members-area link", ok: false, detail: errorMessage(err) });
    await recordRun("hub_link", "error", "Health check couldn't read the members area.", { error: errorMessage(err) });
  }

  // 2. DJs linked to their members-area accounts (unlinked DJs can't be scheduled).
  const { data: links, error: lErr } = await db.from("dj_hub_links").select("dj_id");
  if (lErr) {
    checks.push({ name: "DJ account links", ok: false, detail: lErr.message });
  } else {
    const n = (links ?? []).length;
    const of = roster.length ? ` of ${roster.length}` : "";
    const ok = n > 0;
    const detail = ok ? `${n}${of} members-area accounts are linked to CRM DJs.` : "No DJs are linked yet, so a draft can't schedule anyone. Generate links same-name accounts automatically; link the rest under Account links.";
    checks.push({ name: "DJ account links", ok, detail });
    if (!ok) await recordRun("booking", "warning", detail);
  }

  // 3. Google: the service account (reads the DJ schedule) and the office sign-in.
  if (serviceAccountConfigured()) {
    try {
      await serviceAccountToken();
      checks.push({ name: "Calendar service account", ok: true, detail: `Signed in as ${serviceAccountEmail()}.` });
    } catch (err) {
      checks.push({ name: "Calendar service account", ok: false, detail: errorMessage(err) });
      await recordRun("calendar_sync", "error", "The calendar service account couldn't sign in.", { error: errorMessage(err) });
    }
  } else {
    checks.push({ name: "Calendar service account", ok: false, detail: "Not set up yet (GOOGLE_SERVICE_ACCOUNT_JSON in Vercel). Until then DJs' CRM calendars depend on the office Google sign-in." });
  }
  const conn = await getConnection().catch(() => null);
  const gOk = !!conn && conn.lastSyncStatus !== "error";
  const gDetail = !conn ? "Not connected." : conn.lastSyncStatus === "error" ? (conn.lastSyncError ?? "The last sync failed.") : `Connected as ${conn.connectedEmail ?? "the office account"}.`;
  checks.push({ name: "Office Google sign-in", ok: gOk, detail: gDetail });
  if (!gOk) await recordRun("calendar_sync", "error", "The office Google sign-in isn't working.", { error: gDetail });

  return checks;
}
