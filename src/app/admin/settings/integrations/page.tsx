"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircleAlert, CircleDashed, PlugZap, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { GoogleCalendarCard, NotificationHealthCard } from "@/components/admin/integration-cards";
import { cn } from "@/lib/utils";
import type { EnvIntegration, SharedId, SharedStatus } from "@/lib/integrations/shared";

const BADGE: Record<SharedStatus["status"], { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  live: { label: "Live", cls: "border-status-approved/45 text-status-approved", Icon: CheckCircle2 },
  connected: { label: "Connected", cls: "border-status-approved/45 text-status-approved", Icon: CheckCircle2 },
  needs_setup: { label: "Needs setup", cls: "border-status-pending/50 text-status-pending", Icon: CircleDashed },
  error: { label: "Error", cls: "border-status-declined/45 text-status-declined", Icon: CircleAlert },
  off: { label: "Off", cls: "border-black/20 text-muted", Icon: CircleDashed }
};

const FIELD_LABEL: Record<string, string> = { refreshToken: "API refresh token", apiKey: "API key", appId: "App ID", territory: "Country (two letters)" };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Never");

function StatusBadge({ s }: { s: SharedStatus["status"] }) {
  const b = BADGE[s];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", b.cls)} data-testid="integration-status">
      <b.Icon size={12} aria-hidden /> {b.label}
    </span>
  );
}

function SharedCard({ s, onChange, highlight }: { s: SharedStatus; onChange: (s: SharedStatus) => void; highlight: boolean }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const call = async (op: string, extra: Record<string, unknown> = {}) => {
    setBusy(op);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/integrations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, id: s.id, ...extra }) });
      const j = (await res.json()) as { status?: SharedStatus; error?: string };
      if (!res.ok || !j.status) throw new Error(j.error ?? "Something went wrong");
      onChange(j.status);
      return j.status;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  };
  const secretFields = Object.keys(s.saved);
  const optionFields = s.id === "apple_music" ? ["territory"] : s.id === "soundcharts" ? ["appId"] : [];
  const fields = [...optionFields, ...secretFields];
  const testLabel = s.id === "apple_music" ? "Sync now" : s.id === "crate_request" ? "Check requests" : s.status === "error" ? "Reconnect" : "Test connection";

  return (
    <GlassCard id={s.id} className={cn("flex scroll-mt-24 flex-col gap-3", highlight && "ring-2 ring-gold")} data-tour={`integration-${s.id}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{s.name}</h3>
            <StatusBadge s={s.status} />
          </div>
          <p className="mt-1 text-xs text-muted">{s.blurb}</p>
        </div>
        {s.id !== "crate_request" && <ToggleSwitch checked={s.enabled} onChange={(v: boolean) => void call("configure", { enabled: v })} label={`Use ${s.name}`} />}
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-muted">Status</dt>
          <dd data-testid="integration-detail">{s.detail}</dd>
        </div>
        {s.kind === "chart" && s.id === "apple_music" && (
          <div>
            <dt className="text-muted">Last successful sync</dt>
            <dd>{when(s.lastSyncAt)}</dd>
          </div>
        )}
        <div>
          <dt className="text-muted">Last checked</dt>
          <dd>{when(s.lastTestAt)}</dd>
        </div>
      </dl>
      {fields.length > 0 && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const options = Object.fromEntries(optionFields.filter((f) => form[f] !== undefined).map((f) => [f, form[f]]));
            const secrets = Object.fromEntries(secretFields.filter((f) => form[f]).map((f) => [f, form[f]]));
            void call("configure", { options, secrets }).then((r) => {
              if (r) {
                setForm({});
                setMsg({ ok: true, text: secretFields.length ? "Saved. Keys are stored encrypted on the server. Run Test connection next." : "Saved." });
              }
            });
          }}
        >
          {fields.map((f) => {
            const secret = secretFields.includes(f);
            return (
              <label key={f} className="flex w-full max-w-[22rem] flex-col gap-1 text-xs sm:w-auto sm:min-w-[16rem]">
                <span className="text-muted">
                  {FIELD_LABEL[f] ?? f}
                  {secret && s.saved[f] && " · saved"}
                </span>
                <input
                  type={secret ? "password" : "text"}
                  autoComplete="off"
                  value={form[f] ?? (secret ? "" : (s.options[f] ?? ""))}
                  placeholder={secret ? (s.saved[f] ? "•••••••• (leave blank to keep)" : "Paste here") : ""}
                  onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                  className="h-9 rounded-[10px] border border-black/15 bg-transparent px-3 text-sm focus:border-gold focus:outline-none"
                  aria-label={`${s.name} ${FIELD_LABEL[f] ?? f}`}
                />
              </label>
            );
          })}
          <Button type="submit" variant="secondary" disabled={!!busy}>
            Save
          </Button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={!!busy || !s.enabled} onClick={() => void call("test").then((r) => r && setMsg({ ok: r.status !== "error", text: r.detail }))} data-testid={`test-${s.id}`}>
          {s.id === "apple_music" ? <RefreshCw size={15} aria-hidden /> : <PlugZap size={15} aria-hidden />} {busy === "test" ? "Working…" : testLabel}
        </Button>
        {secretFields.some((f) => s.saved[f]) && (
          <Button variant="text" disabled={!!busy} onClick={() => void call("clear").then((r) => r && setMsg({ ok: true, text: "Saved keys removed." }))}>
            Remove saved keys
          </Button>
        )}
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("rounded-[10px] border px-3 py-2 text-sm", msg.ok ? "border-black/10" : "border-status-declined/40 bg-status-declined/10")}>
          {msg.text}
        </p>
      )}
      {s.updatedBy && <p className="text-[11px] text-muted">Last changed by {s.updatedBy} · {when(s.updatedAt)}</p>}
    </GlassCard>
  );
}

function IntegrationsInner() {
  const [shared, setShared] = useState<SharedStatus[] | null>(null);
  const [app, setApp] = useState<EnvIntegration[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState("");
  const load = useCallback(() => {
    fetch("/api/admin/integrations")
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        setApp(j.app ?? []);
        if (!ok) throw new Error(j.error ?? "Couldn't load integrations");
        setShared(j.shared);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const read = () => setHash(window.location.hash.slice(1));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (hash && shared) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash, shared]);
  const update = (s: SharedStatus) => setShared((cur) => (cur ?? []).map((x) => (x.id === s.id ? s : x)));
  const group = (ids: SharedId[]) => (shared ?? []).filter((s) => ids.includes(s.id));

  return (
    <div className="flex flex-col gap-6" data-tour="integrations-page">
      <Link href="/admin/settings" className="inline-flex items-center gap-1 text-sm text-muted hover:text-gold">
        <ArrowLeft size={14} aria-hidden /> Company Settings
      </Link>
      <PageHeader title="Integrations" subtitle="Connections the whole app shares, managed in one place. Each DJ's own record pools, library and drive are set up in Drive Radar → My Connections." />
      {error && (
        <p role="alert" className="rounded-[10px] border border-status-declined/40 bg-status-declined/10 px-3 py-2 text-sm">
          {error}
        </p>
      )}
      {!shared && !error && <p className="text-sm text-muted">Loading…</p>}
      {shared && (
        <>
          <section className="flex flex-col gap-3" aria-label="Chart feeds for Drive Radar">
            <div data-tour="integrations-charts">
              <h2 className="font-display text-lg">Chart feeds for Drive Radar</h2>
              <p className="mt-1 text-xs text-muted">Set up once here; every DJ&apos;s Drive Radar reads them automatically and shows the source and how fresh it is.</p>
            </div>
            {group(["apple_music", "chartmetric", "soundcharts"]).map((s) => (
              <SharedCard key={s.id} s={s} onChange={update} highlight={hash === s.id} />
            ))}
          </section>
          <section className="flex flex-col gap-3" aria-label="Requests">
            <h2 className="font-display text-lg">Requests</h2>
            {group(["crate_request"]).map((s) => (
              <SharedCard key={s.id} s={s} onChange={update} highlight={hash === s.id} />
            ))}
          </section>
        </>
      )}
      <section className="flex flex-col gap-3" aria-label="Calendar and messages" id="calendar">
        <h2 className="font-display text-lg">Calendar and messages</h2>
        <GoogleCalendarCard />
        <NotificationHealthCard />
      </section>
      {app.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Other app-wide services" id="services" data-tour="integrations-services">
          <h2 className="font-display text-lg">Other app-wide services</h2>
          <GlassCard className="flex flex-col divide-y divide-black/10 p-0">
            {app.map((a) => (
              <div key={a.id} id={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{a.name}</p>
                  <p className="text-xs text-muted">{a.purpose}</p>
                </div>
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", a.configured ? "border-status-approved/45 text-status-approved" : "border-status-pending/50 text-status-pending")}>{a.configured ? "Configured" : "Not set"}</span>
                <span className="text-[11px] text-muted">{a.where}</span>
              </div>
            ))}
          </GlassCard>
          <p className="text-xs text-muted">These keys are set as environment variables in Vercel (Project → Settings → Environment Variables) and take effect after a redeploy. This page only shows whether each one is set, never its value.</p>
        </section>
      )}
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading…</div>}>
      <IntegrationsInner />
    </Suspense>
  );
}
