import { createSign } from "node:crypto";

/**
 * Read-only Google Calendar access that never signs out: a Google Cloud
 * service account whose email has been added to the shared DCDJ calendar
 * ("See all event details"). Set in Vercel, never in source:
 *   GOOGLE_SERVICE_ACCOUNT_JSON  the key file's JSON, pasted whole
 *   GOOGLE_SCHEDULE_CALENDAR_ID  optional; the shared calendar's id when the
 *                                CRM's own Google connection isn't set up
 * Used only to read the DJ schedule calendar. Pushing CRM bookings to
 * Google still uses the office's own sign-in.
 */

interface Key {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
let cached: { token: string; until: number } | null = null;

function readKey(): Key | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const k = JSON.parse(raw) as Partial<Key>;
    if (typeof k.client_email !== "string" || typeof k.private_key !== "string") return null;
    return { client_email: k.client_email, private_key: k.private_key.replace(/\\n/g, "\n"), token_uri: k.token_uri };
  } catch {
    return null;
  }
}

export function serviceAccountConfigured(): boolean {
  return readKey() !== null;
}

/** The service account's email (to share the calendar with). Never the key. */
export function serviceAccountEmail(): string | null {
  return readKey()?.client_email ?? null;
}

export function scheduleCalendarIdFromEnv(): string | null {
  const v = process.env.GOOGLE_SCHEDULE_CALENDAR_ID?.trim();
  return v ? v : null;
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");

/** A short-lived read-only access token, or null when no service account is set. */
export async function serviceAccountToken(): Promise<string | null> {
  const key = readKey();
  if (!key) return null;
  if (cached && cached.until - Date.now() > 2 * 60 * 1000) return cached.token;
  const tokenUri = key.token_uri || "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600 }))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(key.private_key).toString("base64url")}`;
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    throw new Error(`The calendar service account couldn't sign in (${res.status}). Check the key in Vercel. ${text}`);
  }
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, until: Date.now() + body.expires_in * 1000 };
  return body.access_token;
}
