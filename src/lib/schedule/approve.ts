/**
 * Approve the month's draft. Everything is read again first, and each pick
 * is checked again (availability, N/A posts, double bookings, whether the
 * night is still open), because the members area or the calendar may have
 * changed since the draft was made. Then each pick is saved through the
 * existing workflow:
 * - a calendar night: confirmed through the Availability Hub (its own
 *   confirm step: Academy check, history, Google Calendar). No email; the
 *   admin chooses to tell DJs in the Hub as today.
 * - a CRM recurring-booking night: the existing "assign" step (the DJ gets
 *   the usual confirm-or-decline request in My Bookings).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadMonth } from "@/lib/schedule/data";
import { checkManualPick } from "@/lib/schedule/engine";
import { hubConfirm } from "@/lib/schedule/hub";
import { notifyDj } from "@/lib/data/residency";
import { logActivity } from "@/lib/activity";

export interface ApproveResult {
  key: string;
  ok: boolean;
  message: string;
}

export async function approveMonth(db: SupabaseClient, month: string, actor: { userId: string | null; label: string }, onlyKeys?: string[]): Promise<ApproveResult[]> {
  const m = await loadMonth(db, month);
  const { data, error } = await db.from("schedule_items").select("shift_key, dj_id, status, source, night_id, residency_gig_id").eq("month", month);
  if (error) throw error;
  const rows = (data ?? []) as { shift_key: string; dj_id: string | null; status: string; source: string; night_id: string | null; residency_gig_id: string | null }[];
  const draft = rows.map((r) => ({ key: r.shift_key, djId: r.status === "proposed" || r.status === "approved" ? r.dj_id : null }));
  const todo = rows.filter((r) => r.status === "proposed" && r.dj_id && (!onlyKeys || onlyKeys.includes(r.shift_key)));
  const out: ApproveResult[] = [];
  const now = new Date().toISOString();
  const block = async (key: string, text: string) => {
    await db.from("schedule_items").update({ blockers: [{ code: "recheck", text }], updated_at: now, updated_by: actor.label }).eq("month", month).eq("shift_key", key);
    out.push({ key, ok: false, message: text });
  };

  for (const r of todo) {
    const shift = m.input.shifts.find((s) => s.key === r.shift_key);
    const name = m.djNames.get(r.dj_id!) ?? "This DJ";
    if (!shift) { await block(r.shift_key, "This night is no longer on the calendar."); continue; }
    if (shift.state !== "open") { await block(r.shift_key, `This night is now ${shift.state}${shift.currentDjName ? ` with ${shift.currentDjName}` : ""}; it was left as it is.`); continue; }
    const el = checkManualPick(m.input, r.shift_key, r.dj_id!, draft);
    if (!el.ok) { await block(r.shift_key, `Not approved: ${el.why[0]?.text ?? el.label}`); continue; }

    try {
      if (r.source === "hub") {
        const dj = m.input.djs.find((d) => d.id === r.dj_id);
        if (!dj?.wpUserId || !r.night_id) { await block(r.shift_key, `${name} isn't linked to a members-area account.`); continue; }
        const res = await hubConfirm(r.night_id, month, dj.wpUserId);
        if (res.warning) out.push({ key: r.shift_key, ok: true, message: res.warning });
      } else if (r.residency_gig_id) {
        const { data: g, error: gErr } = await db.from("residency_gigs").select("id, event_id, gig_date, dj_id, residencies(name)").eq("id", r.residency_gig_id).maybeSingle();
        if (gErr) throw gErr;
        const gig = g as { id: string; event_id: string; gig_date: string; dj_id: string | null; residencies: { name: string } | null } | null;
        if (!gig) { await block(r.shift_key, "This recurring-booking night no longer exists."); continue; }
        if (gig.dj_id && gig.dj_id !== r.dj_id) { await block(r.shift_key, "Someone was assigned to this night meanwhile; it was left as it is."); continue; }
        const { error: uErr } = await db.from("residency_gigs").update({ dj_id: r.dj_id, coverage: "awaiting", dj_responded_at: null, detached: true, updated_at: now }).eq("id", gig.id);
        if (uErr) throw uErr;
        await notifyDj(db, r.dj_id!, { title: `${gig.residencies?.name ?? "Recurring booking"}: ${gig.gig_date}`, body: "You've been asked to cover this date. Confirm or decline in My Bookings.", eventId: gig.event_id, gigId: gig.id });
        await logActivity({ actorUserId: actor.userId, actorLabel: actor.label, action: "residency.dj_assigned", entityType: "event", entityId: gig.event_id, eventId: gig.event_id, metadata: { gigId: gig.id, djId: r.dj_id, via: "monthly_schedule" } });
      }
      await db.from("schedule_items").update({ status: "approved", blockers: [], updated_at: now, updated_by: actor.label }).eq("month", month).eq("shift_key", r.shift_key);
      out.push({ key: r.shift_key, ok: true, message: `${name} confirmed.` });
    } catch (err) {
      await block(r.shift_key, err instanceof Error ? err.message : "Couldn't save this pick.");
    }
  }
  return out;
}
