import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner } from "@/lib/schedule/guard";
import { AGENTS, type AgentKey } from "@/lib/agents/runs";
import { runHealthChecks } from "@/lib/agents/health";
import { getConnection } from "@/lib/data/calendar-connection";
import { serviceAccountConfigured, serviceAccountEmail, scheduleCalendarIdFromEnv } from "@/lib/google-service-account";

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

/** Run the health checks now (the same checks the daily cron runs). */
export async function POST() {
  const who = await requireScheduleOwner("the Agents page");
  if (who instanceof NextResponse) return who;
  return NextResponse.json({ checks: await runHealthChecks() });
}
