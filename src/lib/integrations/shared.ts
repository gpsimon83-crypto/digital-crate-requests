/**
 * App-wide (shared) integrations, managed in one place: Admin → Settings →
 * Integrations. Config lives in platform_settings.integrations (migration
 * 0083); API keys are encrypted at rest with the server-side
 * EMAIL_CREDENTIALS_KEY and never sent back to the browser.
 *
 * DJ-personal connections (record pools, library, drive) are NOT here: they
 * live in each DJ's Drive Radar → My Connections.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/email-crypto";
import { memoryMode, radarStore } from "@/lib/radar/store";
import type { ChartSnapshot, SharedSource } from "@/lib/radar/state";

export type SharedId = "apple_music" | "chartmetric" | "soundcharts" | "crate_request";

export interface ProviderConfig {
  enabled: boolean;
  /** Encrypted secrets, by field name. Never leaves the server. */
  secrets?: Record<string, string>;
  /** Non-secret settings (territory, app id). */
  options?: Record<string, string>;
  lastSyncAt?: string | null;
  lastCount?: number | null;
  lastTestAt?: string | null;
  lastTestOk?: boolean | null;
  lastError?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}
export type IntegrationsConfig = Partial<Record<SharedId, ProviderConfig>>;

export const APPLE_FEED = (territory: string) => `https://rss.applemarketingtools.com/api/v2/${territory}/music/most-played/100/songs.json`;
export const APPLE_SOURCE = "Apple Music";
export const APPLE_CHART = "Top 100 Songs";
/** Radar refreshes the Apple feed when it's older than this. */
export const APPLE_STALE_MS = 12 * 60 * 60 * 1000;

export const INTEGRATIONS_HREF = "/admin/settings/integrations";

export const SHARED_META: Record<SharedId, { name: string; kind: "chart" | "requests"; secretFields: string[]; optionFields: string[]; blurb: string }> = {
  apple_music: { name: "Apple Music Charts", kind: "chart", secretFields: [], optionFields: ["territory"], blurb: "Apple's public Top 100 most-played songs feed. No account needed. Radar shows it to every DJ and refreshes it twice a day." },
  chartmetric: { name: "Chartmetric", kind: "chart", secretFields: ["refreshToken"], optionFields: [], blurb: "Paid chart and trend data. Paste the API refresh token from your Chartmetric account." },
  soundcharts: { name: "Soundcharts", kind: "chart", secretFields: ["apiKey"], optionFields: ["appId"], blurb: "Paid chart and trend data. Paste the App ID and API key from your Soundcharts account." },
  crate_request: { name: "Crate Request", kind: "requests", secretFields: [], optionFields: [], blurb: "Song requests from your own events. Built in: each DJ only sees counts from events they're booked on, with no guest names or contact details." }
};

/* ---------------- Storage ---------------- */

const gMem = globalThis as unknown as { __integrations?: IntegrationsConfig };

export async function loadIntegrations(): Promise<IntegrationsConfig> {
  if (memoryMode()) return structuredClone((gMem.__integrations ??= {}));
  const { data, error } = await createAdminClient().from("platform_settings").select("integrations").eq("id", true).maybeSingle();
  if (error) {
    if (/integrations/.test(error.message)) throw new IntegrationsError("Shared integrations need migration 0083 (supabase/migrations/0083_shared_integrations.sql). Run it in Supabase.", 503);
    throw error;
  }
  return ((data as { integrations?: IntegrationsConfig } | null)?.integrations ?? {}) as IntegrationsConfig;
}

async function saveIntegrations(cfg: IntegrationsConfig): Promise<void> {
  if (memoryMode()) {
    gMem.__integrations = structuredClone(cfg);
    return;
  }
  const { error } = await createAdminClient().from("platform_settings").update({ integrations: cfg }).eq("id", true);
  if (error) throw error;
}

async function patchProvider(id: SharedId, patch: Partial<ProviderConfig>): Promise<ProviderConfig> {
  const cfg = await loadIntegrations();
  const next: ProviderConfig = { enabled: true, ...cfg[id], ...patch };
  cfg[id] = next;
  await saveIntegrations(cfg);
  return next;
}

export class IntegrationsError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

/* ---------------- Status (safe for the browser) ---------------- */

export interface SharedStatus {
  id: SharedId;
  name: string;
  kind: "chart" | "requests";
  blurb: string;
  enabled: boolean;
  status: SharedSource["status"];
  detail: string;
  lastSyncAt: string | null;
  lastTestAt: string | null;
  lastError: string | null;
  options: Record<string, string>;
  /** Which secret fields have a saved value (values are never returned). */
  saved: Record<string, boolean>;
  updatedBy: string | null;
  updatedAt: string | null;
}

const ago = (iso: string | null | undefined, now: Date) => {
  if (!iso) return "never";
  const m = Math.round((now.getTime() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
};

export function statusOf(id: SharedId, c: ProviderConfig | undefined, now = new Date()): SharedStatus {
  const meta = SHARED_META[id];
  const enabled = c?.enabled ?? true;
  const saved = Object.fromEntries(meta.secretFields.map((f) => [f, !!c?.secrets?.[f]]));
  const hasCreds = meta.secretFields.every((f) => saved[f]) && meta.optionFields.every((f) => id === "apple_music" || !!c?.options?.[f]);
  let status: SharedSource["status"];
  let detail: string;
  if (!enabled) {
    status = "off";
    detail = "Turned off";
  } else if (id === "apple_music") {
    if (c?.lastError && !c.lastSyncAt) {
      status = "error";
      detail = c.lastError;
    } else if (!c?.lastSyncAt) {
      status = "needs_setup";
      detail = "Not synced yet";
    } else {
      status = c.lastError ? "error" : "live";
      detail = c.lastError ? `Last sync failed: ${c.lastError} · last good ${ago(c.lastSyncAt, now)}` : `${c.lastCount ?? 0} songs · updated ${ago(c.lastSyncAt, now)}`;
    }
  } else if (id === "crate_request") {
    status = "connected";
    detail = c?.lastTestAt ? `Built in · ${c.lastCount ?? 0} requests in the last 60 days (checked ${ago(c.lastTestAt, now)})` : "Built in · follows event permissions";
  } else if (!hasCreds) {
    status = "needs_setup";
    detail = "Needs API credentials";
  } else if (c?.lastTestOk === false) {
    status = "error";
    detail = `Connection test failed: ${c.lastError ?? "unknown error"}`;
  } else if (c?.lastTestOk) {
    status = "connected";
    detail = `Credentials verified ${ago(c.lastTestAt, now)} · chart import not enabled yet`;
  } else {
    status = "needs_setup";
    detail = "Credentials saved · run Test connection";
  }
  return {
    id,
    name: meta.name,
    kind: meta.kind,
    blurb: meta.blurb,
    enabled,
    status,
    detail,
    lastSyncAt: c?.lastSyncAt ?? null,
    lastTestAt: c?.lastTestAt ?? null,
    lastError: c?.lastError ?? null,
    options: { ...(id === "apple_music" ? { territory: "us" } : {}), ...(c?.options ?? {}) },
    saved,
    updatedBy: c?.updatedBy ?? null,
    updatedAt: c?.updatedAt ?? null
  };
}

export async function sharedStatuses(now = new Date()): Promise<SharedStatus[]> {
  const cfg = await loadIntegrations();
  return (Object.keys(SHARED_META) as SharedId[]).map((id) => statusOf(id, cfg[id], now));
}

/** What Radar shows every DJ: source name, status and freshness; admins also get the link. */
export function toSharedSources(list: SharedStatus[]): SharedSource[] {
  // Chartmetric and Soundcharts are alternatives: show the one in use, or one "needs setup" line.
  const paid = list.filter((s) => s.id === "chartmetric" || s.id === "soundcharts");
  const paidShown = paid.find((s) => s.status === "connected" || s.status === "error") ?? paid.find((s) => s.enabled) ?? paid[0];
  return list
    .filter((s) => (s.id === "chartmetric" || s.id === "soundcharts" ? s === paidShown : true))
    .map((s) => ({ id: s.id, name: s.id === paidShown?.id && s.status === "needs_setup" ? "Chartmetric or Soundcharts" : s.name, kind: s.kind, status: s.status, detail: s.detail, lastSyncAt: s.lastSyncAt ?? s.lastTestAt, href: `${INTEGRATIONS_HREF}#${s.id}` }));
}

/* ---------------- Configure ---------------- */

export async function configureProvider(id: SharedId, input: { enabled?: boolean; options?: Record<string, string>; secrets?: Record<string, string> }, by: string): Promise<SharedStatus> {
  const meta = SHARED_META[id];
  const cfg = await loadIntegrations();
  const cur: ProviderConfig = cfg[id] ?? { enabled: true };
  const options = { ...(cur.options ?? {}) };
  for (const f of meta.optionFields) {
    const v = input.options?.[f];
    if (typeof v === "string") options[f] = v.trim().slice(0, 120);
  }
  if (id === "apple_music" && options.territory && !/^[a-z]{2}$/.test(options.territory.toLowerCase())) throw new IntegrationsError("Territory is a two-letter country code, like us or gb");
  if (options.territory) options.territory = options.territory.toLowerCase();
  const secrets = { ...(cur.secrets ?? {}) };
  let changedCreds = false;
  for (const f of meta.secretFields) {
    const v = input.secrets?.[f];
    if (typeof v === "string" && v.trim()) {
      secrets[f] = encryptSecret(v.trim().slice(0, 2000));
      changedCreds = true;
    }
  }
  if (meta.optionFields.some((f) => input.options?.[f] !== undefined && input.options[f] !== cur.options?.[f])) changedCreds = true;
  const next: ProviderConfig = { ...cur, enabled: input.enabled ?? cur.enabled, options, secrets, updatedBy: by, updatedAt: new Date().toISOString(), ...(changedCreds ? { lastTestOk: null, lastError: null } : {}) };
  cfg[id] = next;
  await saveIntegrations(cfg);
  return statusOf(id, next);
}

export async function clearCredentials(id: SharedId, by: string): Promise<SharedStatus> {
  const next = await patchProvider(id, { secrets: {}, lastTestOk: null, lastError: null, updatedBy: by, updatedAt: new Date().toISOString() });
  return statusOf(id, next);
}

/* ---------------- Apple Music sync ---------------- */

interface AppleFeed {
  feed?: { updated?: string; results?: { name?: string; artistName?: string }[] };
}

/** Local development only: read a saved copy of the feed (labelled Test Fixture) because the dev sandbox can't reach Apple. */
async function appleFixture(): Promise<AppleFeed | null> {
  const path = memoryMode() ? process.env.RADAR_DEV_APPLE_FIXTURE : undefined;
  if (!path) return null;
  const { readFile } = await import("fs/promises");
  return JSON.parse(await readFile(path, "utf8")) as AppleFeed;
}

export async function syncAppleMusic(now = new Date()): Promise<SharedStatus> {
  const cfg = await loadIntegrations();
  const cur = cfg.apple_music ?? { enabled: true };
  if (!cur.enabled) throw new IntegrationsError("Apple Music Charts is turned off");
  const territory = cur.options?.territory ?? "us";
  try {
    const fixture = await appleFixture();
    let feed: AppleFeed;
    if (fixture) feed = fixture;
    else {
      const res = await fetch(APPLE_FEED(territory), { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Apple returned ${res.status}`);
      feed = (await res.json()) as AppleFeed;
    }
    const entries = (feed.feed?.results ?? [])
      .map((r, i) => ({ rank: i + 1, artist: String(r.artistName ?? "").trim(), title: String(r.name ?? "").trim() }))
      .filter((e) => e.artist && e.title)
      .slice(0, 100);
    if (!entries.length) throw new Error("The feed had no songs");
    const date = (feed.feed?.updated && !Number.isNaN(Date.parse(feed.feed.updated)) ? new Date(feed.feed.updated) : now).toISOString().slice(0, 10);
    const snap: ChartSnapshot = { id: `apple-${territory}-${date}`, office: true, source: APPLE_SOURCE, chart: APPLE_CHART, territory: territory.toUpperCase(), date, entries, origin: fixture ? "fixture" : "live", importedAt: now.toISOString() };
    await radarStore().upsertOfficeSnapshots([snap]);
    const next = await patchProvider("apple_music", { lastSyncAt: now.toISOString(), lastCount: entries.length, lastError: null, lastTestAt: now.toISOString(), lastTestOk: true });
    return statusOf("apple_music", next, now);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const next = await patchProvider("apple_music", { lastError: msg.slice(0, 200), lastTestAt: now.toISOString(), lastTestOk: false });
    return statusOf("apple_music", next, now);
  }
}

/** Radar calls this on load: refreshes Apple Music when it's stale. Failures are recorded, never thrown. */
export async function refreshStaleSharedCharts(now = new Date()): Promise<void> {
  try {
    const cfg = await loadIntegrations();
    const a = cfg.apple_music ?? { enabled: true };
    if (!a.enabled) return;
    const last = Math.max(a.lastSyncAt ? Date.parse(a.lastSyncAt) : 0, a.lastTestAt ? Date.parse(a.lastTestAt) : 0);
    // A recent failed attempt also waits, so a broken feed isn't hit on every page load.
    if (now.getTime() - last < (a.lastTestOk === false ? 60 * 60 * 1000 : APPLE_STALE_MS)) return;
    await syncAppleMusic(now);
  } catch {
    /* Before migration 0083, or no network: Radar still loads. */
  }
}

/* ---------------- Tests ---------------- */

const secret = (c: ProviderConfig | undefined, f: string) => {
  const v = c?.secrets?.[f];
  return v ? decryptSecret(v) : null;
};

async function crateRequestCount(now: Date): Promise<number> {
  if (memoryMode()) return 0;
  const since = new Date(now.getTime() - 60 * 86400000).toISOString();
  const { count, error } = await createAdminClient().from("song_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
  if (error) throw error;
  return count ?? 0;
}

export async function testProvider(id: SharedId, now = new Date()): Promise<SharedStatus> {
  if (id === "apple_music") return syncAppleMusic(now);
  const cfg = await loadIntegrations();
  const c = cfg[id];
  if (id === "crate_request") {
    const n = await crateRequestCount(now);
    return statusOf(id, await patchProvider(id, { lastTestAt: now.toISOString(), lastTestOk: true, lastCount: n, lastError: null }), now);
  }
  let ok = false;
  let error: string | null = null;
  try {
    if (id === "chartmetric") {
      const token = secret(c, "refreshToken");
      if (!token) throw new IntegrationsError("Save the refresh token first");
      const res = await fetch("https://api.chartmetric.com/api/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshtoken: token }), signal: AbortSignal.timeout(15000) });
      const j = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !j.token) throw new Error(j.error ?? `Chartmetric returned ${res.status}`);
      ok = true;
    } else {
      const key = secret(c, "apiKey");
      const appId = c?.options?.appId;
      if (!key || !appId) throw new IntegrationsError("Save the App ID and API key first");
      // A known artist lookup: proves the key works without pulling paid data.
      const res = await fetch("https://customer.api.soundcharts.com/api/v2/artist/11e81bcc-9c1c-ce38-b96b-a0369fe50396", { headers: { "x-app-id": appId, "x-api-key": key }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "Soundcharts refused the App ID or key" : `Soundcharts returned ${res.status}`);
      ok = true;
    }
  } catch (err) {
    if (err instanceof IntegrationsError) throw err;
    error = (err instanceof Error ? err.message : String(err)).slice(0, 200);
  }
  return statusOf(id, await patchProvider(id, { lastTestAt: now.toISOString(), lastTestOk: ok, lastError: error }), now);
}

/* ---------------- Other app-wide integrations (set in Vercel), shown on the same page ---------------- */

export interface EnvIntegration {
  id: string;
  name: string;
  purpose: string;
  configured: boolean;
  where: string;
}

/** Presence only: values are never read into the response. */
export function envIntegrations(): EnvIntegration[] {
  const has = (...names: string[]) => names.every((n) => !!process.env[n]);
  return [
    { id: "resend", name: "Resend (email sending)", purpose: "System and client emails", configured: has("RESEND_API_KEY"), where: "RESEND_API_KEY in Vercel" },
    { id: "twilio", name: "Twilio (text messages)", purpose: "SMS alerts and client texts", configured: has("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"), where: "TWILIO_* in Vercel" },
    { id: "stripe", name: "Stripe", purpose: "Deposits and payments", configured: has("STRIPE_SECRET_KEY"), where: "STRIPE_SECRET_KEY in Vercel" },
    { id: "signwell", name: "SignWell", purpose: "Contract signatures", configured: has("SIGNWELL_API_KEY"), where: "SIGNWELL_API_KEY in Vercel" },
    { id: "spotify", name: "Spotify", purpose: "Song search and album art on request pages", configured: has("SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"), where: "SPOTIFY_CLIENT_* in Vercel" },
    { id: "wordpress", name: "WordPress sign-in (SSO)", purpose: "Sign-in from the main website", configured: has("SSO_SHARED_SECRET"), where: "SSO_SHARED_SECRET in Vercel" },
    { id: "anthropic", name: "Claude (AI drafting)", purpose: "AI-assisted drafts", configured: has("ANTHROPIC_API_KEY"), where: "ANTHROPIC_API_KEY in Vercel" }
  ];
}
