/**
 * Agent runs: every automated job writes one row per run, so the Agents page
 * can show what ran, what it did and what broke. A failure also sends the
 * owner(s) a CRM notification, so a quietly broken link gets noticed the same day.
 */

import { createAdminClient } from "@/lib/supabase/admin";

export const AGENTS = {
  booking: { name: "Monthly DJ Booking Agent", fix: { label: "Open the Monthly DJ Schedule", href: "/admin/schedule/monthly" } },
  hub_link: { name: "Members-area link (Availability Hub)", fix: { label: "Check the members-area link", href: "/admin/agents" } },
  calendar_sync: { name: "Google Calendar sync", fix: { label: "Open Integrations", href: "/admin/settings/integrations" } }
} as const;
export type AgentKey = keyof typeof AGENTS;

export async function recordRun(agent: AgentKey, status: "ok" | "warning" | "error", summary: string, opts: { error?: string; meta?: Record<string, unknown>; startedAt?: string } = {}) {
  try {
    const db = createAdminClient();
    await db.from("agent_runs").insert({
      agent,
      status,
      started_at: opts.startedAt ?? new Date().toISOString(),
      finished_at: new Date().toISOString(),
      summary: summary.slice(0, 500),
      error: opts.error ? opts.error.slice(0, 1000) : null,
      meta: opts.meta ?? {}
    });
    if (status === "error") await alertOwners(`${AGENTS[agent].name} failed`, opts.error ?? summary);
  } catch {
    // The run log is informational; never break the job that called it.
  }
}

/** One notification per owner (and per login on the schedule access list), at most one per agent per 6 hours. */
async function alertOwners(title: string, body: string) {
  const db = createAdminClient();
  const since = new Date(Date.now() - 6 * 3600000).toISOString();
  const { data: recent } = await db.from("notifications").select("id").eq("type", "agent_failed").eq("title", title).gte("created_at", since).limit(1);
  if (recent?.length) return;
  const owners: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users ?? [];
    for (const u of users) if ((u.app_metadata as { role?: string } | null)?.role === "owner") owners.push(u.id);
    if (users.length < 200) break;
  }
  const { data: named } = await db.from("schedule_access").select("user_id");
  for (const r of (named ?? []) as { user_id: string }[]) if (!owners.includes(r.user_id)) owners.push(r.user_id);
  if (!owners.length) return;
  await db.from("notifications").insert(owners.map((user_id) => ({ user_id, type: "agent_failed", title, body: body.slice(0, 500), entity_type: "agent" })));
}
