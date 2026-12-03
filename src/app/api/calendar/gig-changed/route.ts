import { NextResponse } from "next/server";
import { isPartnerRequest, readJson } from "@/lib/security/request-context";
import { syncChangedGig } from "@/lib/calendar-sync";
import { errorMessage } from "@/lib/error-message";

/**
 * Called by the members area (digitalcratedjs.com) right after an admin
 * changes a gig's date or DJ in the Availability Hub. Authenticated with
 * the shared partner key (INQUIRY_PARTNER_SECRET = DC_CRM_PARTNER_KEY).
 * The body only names the Google event; every date is read from Google.
 */
export async function POST(req: Request) {
  if (!isPartnerRequest(req.headers)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const body = (await readJson(req)) as { eventId?: unknown } | null;
  const raw = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  const eventId = raw && raw.length <= 1024 && /^[A-Za-z0-9_\-@.]+$/.test(raw) ? raw : null;
  try {
    const result = await syncChangedGig(eventId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
