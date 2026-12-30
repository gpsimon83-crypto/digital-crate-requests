"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Check, X, AlertTriangle, Activity } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { StatusChip, type StatusTone } from "@/components/ui/status-chip";

type Run = { id: string; status: "ok" | "warning" | "error"; started_at: string; summary: string | null; error: string | null };
type Agent = { key: string; name: string; fix: { label: string; href: string }; last: Run | null; lastError: Run | null; history: Run[] };
type Google = { connected: boolean; email: string | null; lastSyncedAt: string | null; lastSyncStatus: string | null; lastSyncError: string | null; scheduleCalendar: string | null; serviceAccount: boolean; serviceAccountEmail: string | null };
type Check = { name: string; ok: boolean; detail: string };

const TONE: Record<Run["status"], { label: string; tone: StatusTone }> = { ok: { label: "Working", tone: "approved" }, warning: { label: "Needs a look", tone: "pending" }, error: { label: "Failed", tone: "urgent" } };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Admin → Agents (owner only): every automated job, whether its last run
 * worked, what broke and where to fix it. A failure also sends the owner a
 * notification, so this page is where you land from that bell.
 */
export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [google, setGoogle] = useState<Google | null>(null);
  const [setup, setSetup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/agents", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) {
      setAgents([]);
      return setError(j.error || "Couldn't load the agents.");
    }
    setAgents(j.agents);
    setGoogle(j.google);
    setSetup(j.setup);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function runChecks() {
    setChecks(null);
    const r = await fetch("/api/admin/agents", { method: "POST" });
    const j = await r.json();
    if (!r.ok) return setError(j.error || "Couldn't run the checks.");
    setChecks(j.checks);
    await load();
  }

  return (
    <>
      <PageHeader title="Agents" subtitle="Your automated jobs: whether each one is working, what broke, and where to fix it." action={<Button variant="primary" onClick={runChecks} data-tour="agents-check"><Activity size={15} /> Run health check</Button>} />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-6">
        {setup && <p className="rounded-[10px] border border-status-pending/40 bg-status-pending/10 p-3 text-sm">One step first: run <code>supabase/migrations/0087_monthly_dj_schedule.sql</code> in Supabase so runs can be recorded.</p>}
        {error && <p className="rounded-[10px] border border-status-urgent/40 bg-status-urgent/10 p-3 text-sm" role="alert">{error}</p>}

        {checks && (
          <GlassCard className="flex flex-col gap-2 p-4">
            <h2 className="text-sm font-semibold">Health check</h2>
            <ul className="flex flex-col gap-1 text-sm">
              {checks.map((c) => (
                <li key={c.name} className="flex gap-2">{c.ok ? <Check size={15} className="mt-0.5 shrink-0 text-status-approved" /> : <X size={15} className="mt-0.5 shrink-0 text-status-urgent" />}<span><strong>{c.name}:</strong> {c.detail}</span></li>
              ))}
            </ul>
          </GlassCard>
        )}

        {google && (
          <GlassCard className="flex flex-col gap-2 p-4 text-sm" data-tour="agents-google">
            <h2 className="font-semibold">Google Calendar</h2>
            <p>
              <strong>Office sign-in:</strong>{" "}
              {!google.connected ? "not connected." : google.lastSyncStatus === "error" ? <span className="text-status-urgent">{google.lastSyncError ?? "the last sync failed."}</span> : <>working ({google.email}){google.lastSyncedAt ? `, last sync ${when(google.lastSyncedAt)}` : ""}.</>}{" "}
              <Link className="underline" href="/admin/settings/integrations">Open Integrations</Link>
            </p>
            <p>
              <strong>Service account (reads the DJ schedule, never signs out):</strong>{" "}
              {google.serviceAccount ? <>set up as <code>{google.serviceAccountEmail}</code>. Share the DJ schedule calendar with that address (&ldquo;See all event details&rdquo;).</> : "not set up yet. Add GOOGLE_SERVICE_ACCOUNT_JSON in Vercel; until then the DJ schedule depends on the office sign-in."}
            </p>
            {!google.scheduleCalendar && <p className="text-status-pending">No DJ schedule calendar is chosen yet (Integrations, or GOOGLE_SCHEDULE_CALENDAR_ID in Vercel).</p>}
          </GlassCard>
        )}

        {agents === null ? <p className="text-sm text-muted">Loading…</p> : (
          <div className="flex flex-col gap-3" data-tour="agents-list">
            {agents.map((a) => {
              const t = a.last ? TONE[a.last.status] : null;
              return (
                <GlassCard key={a.key} className="flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot size={16} className="text-muted" />
                    <h2 className="text-sm font-semibold">{a.name}</h2>
                    {t ? <StatusChip tone={t.tone}>{t.label}</StatusChip> : <StatusChip tone="muted">Hasn&apos;t run yet</StatusChip>}
                    <Link className="ml-auto text-sm underline" href={a.fix.href}>{a.fix.label}</Link>
                  </div>
                  {a.last && <p className="text-sm">{when(a.last.started_at)}: {a.last.summary}</p>}
                  {a.lastError && (
                    <p className="flex gap-2 text-sm text-status-urgent"><AlertTriangle size={15} className="mt-0.5 shrink-0" /> Last failure {when(a.lastError.started_at)}: {a.lastError.error ?? a.lastError.summary}</p>
                  )}
                  {a.history.length > 1 && (
                    <>
                      <button className="self-start text-xs text-muted underline" onClick={() => setOpen(open === a.key ? null : a.key)}>{open === a.key ? "Hide history" : `History (${a.history.length})`}</button>
                      {open === a.key && (
                        <ul className="flex flex-col gap-1 text-xs">
                          {a.history.map((r) => <li key={r.id}><span className="font-semibold">{TONE[r.status].label}</span> · {when(r.started_at)} · {r.summary}{r.error ? ` (${r.error})` : ""}</li>)}
                        </ul>
                      )}
                    </>
                  )}
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
