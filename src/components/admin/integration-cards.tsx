"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { CalendarDays } from "lucide-react";

/* Moved from Platform Settings to Admin → Settings → Integrations (unchanged). */

interface CalendarConnection {
  googleCalendarId: string;
  connectedEmail: string | null;
  connectedAt: string;
  lastSyncedAt: string | null;
  lastSyncStatus: string | null;
  lastSyncError: string | null;
  scheduleCalendarId?: string | null;
  scheduleCalendarName?: string | null;
}

export function NotificationHealthCard() {
  const [health, setHealth] = useState<{
    email: { apiKeySet: boolean; fromSet: boolean; from: string | null; alertRecipients: number };
    sms: { twilioSet: boolean; alertPhoneSet: boolean };
  } | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    fetch("/api/admin/notification-health")
      .then((r) => r.json())
      .then((data) => setHealth(data.email ? data : null))
      .catch(() => setHealth(null));
  }, []);

  async function sendTest() {
    setTesting(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/notification-health", { method: "POST" });
      const data = await res.json();
      setResult(
        data.ok
          ? { ok: true, message: `Test sent to ${data.recipients.join(", ")}. Check those inboxes (and spam).` }
          : { ok: false, message: data.error || "The test email failed." }
      );
    } catch {
      setResult({ ok: false, message: "Something went wrong sending the test." });
    } finally {
      setTesting(false);
    }
  }

  const rows = health
    ? [
        { ok: health.email.apiKeySet, label: "Email service connected" },
        { ok: health.email.fromSet, label: health.email.from ? `Sending as ${health.email.from}` : "Sender address set" },
        { ok: health.email.alertRecipients > 0, label: `Alert emails go to ${health.email.alertRecipients} address${health.email.alertRecipients === 1 ? "" : "es"}` },
        { ok: health.sms.twilioSet && health.sms.alertPhoneSet, label: "Text alerts to your phone" }
      ]
    : [];

  return (
    <GlassCard className="flex flex-col gap-3">
      <div>
        <p className="text-sm font-semibold">Email &amp; text alerts</p>
        <p className="text-xs text-muted">Client confirmations and new-submission alerts. If one ever fails, it shows up in your Notifications.</p>
      </div>
      {health === null ? (
        <p className="text-xs text-muted">Checking…</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <p key={r.label} className={`flex items-center gap-2 text-sm ${r.ok ? "" : "text-status-declined"}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${r.ok ? "bg-status-approved" : "bg-status-declined"}`} />
              {r.label}
              {!r.ok && <span className="text-xs">— not set up</span>}
            </p>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" onClick={sendTest} disabled={testing || health === null}>
          {testing ? "Sending…" : "Send test email"}
        </Button>
        {result && <span className={`text-xs ${result.ok ? "text-status-approved" : "text-status-declined"}`}>{result.message}</span>}
      </div>
    </GlassCard>
  );
}

export function GoogleCalendarCard() {
  const searchParams = useSearchParams();
  const justConnected = searchParams.get("calendar") === "connected";
  const connectError = searchParams.get("calendar") === "error";
  const scopeError = searchParams.get("calendar") === "scope";

  const [connection, setConnection] = useState<CalendarConnection | null | undefined>(undefined);
  const [disconnecting, setDisconnecting] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [calendars, setCalendars] = useState<{ id: string; name: string; primary: boolean }[] | null>(null);
  const [calError, setCalError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [savingPick, setSavingPick] = useState(false);

  function loadCalendars() {
    fetch("/api/admin/calendar/calendars")
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.error || "Couldn't list your calendars.");
        setCalendars(d.calendars ?? []);
      })
      .catch((e) => setCalError(e instanceof Error ? e.message : "Couldn't list your calendars."));
  }

  async function saveSchedule() {
    setSavingPick(true);
    setPullNote(null);
    try {
      const res = await fetch("/api/admin/calendar", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduleCalendarId: pick || null }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't save that.");
      setPullNote({ ok: true, text: pick ? `Saved. ${d.pulled ?? 0} calendar entries read. Each DJ now sees the ones with their name.` : "Saved. No DJ schedule calendar is read now." });
      setPick(null);
      load();
    } catch (e) {
      setPullNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't save that." });
    } finally {
      setSavingPick(false);
    }
  }
  const [pullNote, setPullNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleFullPull() {
    setPulling(true);
    setPullNote(null);
    try {
      const res = await fetch("/api/admin/calendar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ full: true }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "The pull didn't finish.");
      setPullNote({ ok: true, text: `Done: ${d.pulled} calendar entries read. DJs now see their dates from the past year onward.` });
      load();
    } catch (e) {
      setPullNote({ ok: false, text: e instanceof Error ? e.message : "The pull didn't finish." });
    } finally {
      setPulling(false);
    }
  }

  function load() {
    fetch("/api/admin/calendar")
      .then((r) => r.json())
      .then((data) => setConnection(data.connection ?? null))
      .catch(() => setConnection(null));
  }

  useEffect(load, []);
  useEffect(() => {
    if (connection && calendars === null && !calError) loadCalendars();
  }, [connection, calendars, calError]);

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      await fetch("/api/admin/calendar", { method: "DELETE" });
      load();
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <GlassCard className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <CalendarDays size={18} className="shrink-0 text-gold" />
        <div className="flex-1">
          <p className="text-sm font-semibold">Google Calendar</p>
          <p className="text-xs text-muted">Two-way sync — confirmed bookings appear on your calendar, and your busy times block public booking slots.</p>
        </div>
      </div>

      {justConnected && <p className="text-xs text-status-approved">Connected — the next sync runs within 15 minutes.</p>}
      {connectError && <p className="text-xs text-status-declined">Something went wrong connecting to Google. Try again.</p>}
      {scopeError && (
        <p role="alert" className="text-xs text-status-declined">
          Google didn&apos;t give the CRM calendar access. Connect again, and on Google&apos;s screen tick the box for calendar access (&ldquo;See, edit, share, and permanently delete all the calendars…&rdquo;) before pressing Continue.
        </p>
      )}

      {connection === undefined && <p className="text-xs text-muted">Loading…</p>}

      {connection === null && (
        <a href="/api/admin/calendar/oauth/start">
          <Button variant="primary" size="sm">
            Connect Google Calendar
          </Button>
        </a>
      )}

      {connection && (
        <div className="flex flex-col gap-2 text-xs text-muted">
          <p>
            Connected as <span className="text-foreground">{connection.connectedEmail ?? "unknown account"}</span>
          </p>
          <p>
            {connection.lastSyncedAt
              ? `Last synced ${new Date(connection.lastSyncedAt).toLocaleString()}${connection.lastSyncStatus === "error" ? " — last run failed" : ""}`
              : "Not synced yet — first run within 15 minutes."}
          </p>
          {connection.lastSyncStatus === "error" && connection.lastSyncError && (
            <p className="text-status-declined">{/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(connection.lastSyncError) ? "Last sync failed: Google didn't give the CRM calendar access. Reconnect and tick the calendar access box." : connection.lastSyncError}</p>
          )}
          <p>
            Bookings go to: <span className="text-foreground">{connection.googleCalendarId === "primary" ? `the main calendar of ${connection.connectedEmail ?? "this account"}` : connection.googleCalendarId}</span>.
          </p>
          <div className="flex flex-col gap-1.5 rounded-[10px] border border-border p-3" data-tour="calendar-schedule-pick">
            <label htmlFor="schedule-cal" className="font-semibold text-foreground">
              DJ schedule calendar
            </label>
            <span>
              The calendar your DJs write their gigs on (like &ldquo;Young Wedding - Penny&rdquo;). Each DJ sees the entries with their name on their own Calendar page. It&apos;s only read, never changed, and doesn&apos;t block booking times.
            </span>
            {calError ? (
              <span role="alert" className="text-status-declined">{/invalid_grant|signed the CRM out/.test(calError) ? "Google signed the CRM out of this calendar, so the list of calendars can't load. Press Reconnect Google Calendar below and sign in again." : /403|insufficient/i.test(calError) ? "Google didn't give the CRM calendar access. Press Reconnect Google Calendar below, and on Google's screen tick the calendar access box before pressing Continue." : calError}</span>
            ) : calendars === null ? (
              <span>Loading your calendars…</span>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="schedule-cal"
                  value={pick ?? connection.scheduleCalendarId ?? ""}
                  onChange={(e) => setPick(e.target.value)}
                  className="min-w-0 max-w-full rounded-[10px] border border-black/10 bg-panel px-3 py-2 text-sm text-foreground focus:border-gold focus:outline-none"
                >
                  <option value="">None (only the main calendar)</option>
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.primary ? " (main)" : ""}
                    </option>
                  ))}
                </select>
                <Button variant="primary" size="sm" onClick={saveSchedule} disabled={savingPick || pick === null || pick === (connection.scheduleCalendarId ?? "")}>
                  {savingPick ? "Reading the calendar…" : "Use this calendar"}
                </Button>
              </div>
            )}
            {!calError && calendars !== null && !connection.scheduleCalendarId && (
              <span className="text-status-declined">Not chosen yet, so DJs only see dates from the main calendar.</span>
            )}
          </div>
          <div className="flex flex-col gap-1" data-tour="calendar-full-pull">
            <Button variant="secondary" size="sm" onClick={handleFullPull} disabled={pulling} className="w-fit">
              {pulling ? "Pulling the calendar…" : "Pull the whole calendar again"}
            </Button>
            <span>Reads every entry from a year ago onward. Use it once after connecting, or if a DJ says a date is missing.</span>
            {pullNote && (
              <span role="status" className={pullNote.ok ? "text-status-approved" : "text-status-declined"}>
                {pullNote.text}
              </span>
            )}
          </div>
          {(/invalid_grant|signed the CRM out|403|insufficient/i.test(`${calError ?? ""} ${connection.lastSyncError ?? ""}`)) && (
            <a href="/api/admin/calendar/oauth/start" className="w-fit">
              <Button variant="primary" size="sm">Reconnect Google Calendar</Button>
            </a>
          )}
          <Button variant="destructive" size="sm" onClick={handleDisconnect} disabled={disconnecting} className="w-fit">
            {disconnecting ? "Disconnecting…" : "Disconnect"}
          </Button>
        </div>
      )}
    </GlassCard>
  );
}

