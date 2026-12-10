import type { SupabaseClient } from "@supabase/supabase-js";
import { logActivity } from "@/lib/activity";
import { notifyStaff } from "@/lib/notify-submission";

/** A new visit after this long away. */
export const VISIT_GAP_MS = 30 * 60_000;

/** Whether this open starts a new visit (first ever, or after 30 minutes away). */
export function isNewVisit(last: string | null | undefined, now: Date): boolean {
  return !last || now.getTime() - Date.parse(last) >= VISIT_GAP_MS;
}

/**
 * Records that the client opened this event's portal page (migration 0076).
 * The first open alerts the office in the app (no email); every visit goes
 * in the project's activity log. Never throws and never slows the page.
 */
export async function recordPortalOpen(db: SupabaseClient, eventId: string, viewer: { id: string; email: string | null }, now = new Date()) {
  try {
    const { data, error } = await db.from("events").select("title, portal_first_opened_at, portal_last_opened_at, portal_open_count").eq("id", eventId).maybeSingle();
    if (error || !data) return; // migration 0076 not run yet
    const row = data as { title: string | null; portal_first_opened_at: string | null; portal_last_opened_at: string | null; portal_open_count: number | null };
    const visit = isNewVisit(row.portal_last_opened_at, now);
    const first = !row.portal_first_opened_at;
    await db
      .from("events")
      .update({
        portal_last_opened_at: now.toISOString(),
        portal_last_opened_by: viewer.email,
        ...(first ? { portal_first_opened_at: now.toISOString() } : {}),
        ...(visit ? { portal_open_count: (row.portal_open_count ?? 0) + 1 } : {})
      })
      .eq("id", eventId);
    if (!visit) return;
    await logActivity({ actorUserId: viewer.id, actorLabel: viewer.email, action: first ? "portal.first_opened" : "portal.opened", entityType: "event", entityId: eventId, eventId });
    if (first) {
      await notifyStaff({
        type: "portal_opened",
        title: "Client opened their portal",
        body: `${viewer.email ?? "The client"} opened the portal for ${row.title ?? "their event"} for the first time.`,
        eventId
      });
    }
  } catch {
    // tracking is best-effort
  }
}
