import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/cron-auth";
import { runCalendarSync } from "@/lib/calendar-sync";
import { recordRun } from "@/lib/agents/runs";
import { errorMessage } from "@/lib/error-message";

/**
 * Two-way Google Calendar sync, batched (see vercel.json) rather than
 * pushed inline on every event write — small business, small event count,
 * so a full idempotent reconciliation every run is simpler and more
 * robust than change-tracking, at negligible extra API-call cost.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!cronAuthorized(auth)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runCalendarSync();
    const via = result.scheduleVia === "service_account" ? "service account" : result.scheduleVia === "office_sign_in" ? "office sign-in" : "nothing";
    if (!result.connected && result.scheduleVia) {
      await recordRun("calendar_sync", "warning", `DJ schedule read by the ${via} (${result.pulled} changes). The office Google sign-in isn't working, so CRM bookings aren't being sent to Google.`);
    } else {
      await recordRun("calendar_sync", result.connected ? "ok" : "warning", result.connected ? `Sent ${result.pushed}, read ${result.pulled}. DJ schedule read by the ${via}.` : "Google Calendar isn't connected.");
    }
    return NextResponse.json(result);
  } catch (err) {
    await recordRun("calendar_sync", "error", "The daily Google Calendar sync failed.", { error: errorMessage(err) });
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
