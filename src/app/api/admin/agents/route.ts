import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner } from "@/lib/schedule/guard";
import { AGENTS, recordRun, type AgentKey } from "@/lib/agents/runs";
import { fetchHubMonth } from "@/lib/schedule/hub";
import { getConnection } from "@/lib/data/calendar-connection";
import { serviceAccountConfigured, serviceAccountEmail, scheduleCalendarIdFromEnv, serviceAccountToken } from "@/lib/google-service-account";
import { errorMessage } from "@/lib/error-message";

// Reading the members area can take a while (two months of the shared calendar).
export const maxDuration = 60;

type Run = { id: string; agent: AgentKey; status: "ok" | "warning" | "error"; started_at: string; finished_at: string | null; summary: string | null; error: string | null };

/** Admin → Agents: each automated job's last run, history, and a live health check. Owner only. */
export async function GET() {
  const who = await requireScheduleOwner("the Agents page");
  if (who instanceof NextResponse) return who;
  const db = createAdminClient();
  const { data, error } = await db.from("agent_runs").select("id, agent, status, started_at, finished_at, summary, error").order("started_at", { ascending: false }).limit(150);
  const setup = !!error && /relation .* does not exist|schema cache/i.test(error.message);
  if (error && !setup) return NextResponse.json({ error: error.message }, { status: 503 });
  const runs = (data ?? []) as Run[];
  const conn = await getConnection().catch(() => null);
  return NextResponse.json({
    setup,
    agents: (Object.keys(AGENTS) as AgentKey[]).map((key) => {
      const mine = runs.filter((r) => r.agent === key);
      return { key, name: AGENTS[key].name, fix: AGENTS[key].fix, last: mine[0] ?? null, lastError: mine.find((r) => r.status === "error") ?? null, history: mine.slice(0, 20) };
    }),
    google: {
      connected: !!conn,
      email: conn?.connectedEmail ?? null,
      lastSyncedAt: conn?.lastSyncedAt ?? null,
      lastSyncStatus: conn?.lastSyncStatus ?? null,
      lastSyncError: conn?.lastSyncError ?? null,
      scheduleCalendar: conn?.scheduleCalendarName ?? (scheduleCalendarIdFromEnv() ? "Set in Vercel" : null),
      serviceAccount: serviceAccountConfigured(),
      serviceAccountEmail: serviceAccountEmail()
    }
  });
}

/** Run the health checks now: read this month from the members area, and sign the calendar service account in. */
export async function POST() {
  const who = await requireScheduleOwner("the Agents page");
  if (who instanceof NextResponse) return who;
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  try {
    const hub = await fetchHubMonth(month);
    const detail = `Read ${hub.roster.length} DJ accounts, ${hub.submitted.length} with availability marked, and ${hub.gigs.length} gigs this month.`;
    checks.push({ name: "Members-area link", ok: true, detail });
    await recordRun("hub_link", "ok", `Health check: ${detail}`);
  } catch (err) {
    checks.push({ name: "Members-area link", ok: false, detail: errorMessage(err) });
    await recordRun("hub_link", "error", "Health check couldn't read the members area.", { error: errorMessage(err) });
  }
  if (serviceAccountConfigured()) {
    try {
      await serviceAccountToken();
      checks.push({ name: "Calendar service account", ok: true, detail: `Signed in as ${serviceAccountEmail()}.` });
    } catch (err) {
      checks.push({ name: "Calendar service account", ok: false, detail: errorMessage(err) });
      await recordRun("calendar_sync", "error", "The calendar service account couldn't sign in.", { error: errorMessage(err) });
    }
  } else {
    checks.push({ name: "Calendar service account", ok: false, detail: "Not set up yet (GOOGLE_SERVICE_ACCOUNT_JSON in Vercel). Until then the DJ schedule depends on the office Google sign-in." });
  }
  const conn = await getConnection().catch(() => null);
  checks.push({
    name: "Office Google sign-in",
    ok: !!conn && conn.lastSyncStatus !== "error",
    detail: !conn ? "Not connected." : conn.lastSyncStatus === "error" ? (conn.lastSyncError ?? "The last sync failed.") : `Connected as ${conn.connectedEmail ?? "the office account"}.`
  });
  return NextResponse.json({ checks });
}
