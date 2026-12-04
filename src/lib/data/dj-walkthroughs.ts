import type { SupabaseClient } from "@supabase/supabase-js";
import { DJ_WALKTHROUGHS, djWalkthrough } from "@/lib/dj-walkthroughs";

/**
 * Which walkthroughs the office has sent to DJs, and how far each DJ got.
 * Tables from migration 0072_dj_walkthroughs.sql; everything here copes
 * with them not existing yet (ready: false).
 */
type Db = SupabaseClient;

export interface SendRow {
  tour_id: string;
  audience: "all" | "some";
  dj_ids: string[];
  sent_at: string;
  active: boolean;
}
export interface ProgressRow {
  dj_id: string;
  tour_id: string;
  status: "started" | "done";
  updated_at: string;
}

export function missingTable(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? ""));
}

/** Is this walkthrough meant for this DJ? */
export function sentTo(send: Pick<SendRow, "audience" | "dj_ids" | "active">, djId: string): boolean {
  return send.active && (send.audience === "all" || send.dj_ids.includes(djId));
}

export async function listSends(db: Db): Promise<{ ready: boolean; sends: SendRow[]; progress: ProgressRow[] }> {
  const s = await db.from("dj_walkthrough_sends").select("tour_id, audience, dj_ids, sent_at, active");
  if (s.error) {
    if (missingTable(s.error)) return { ready: false, sends: [], progress: [] };
    throw s.error;
  }
  const p = await db.from("dj_walkthrough_progress").select("dj_id, tour_id, status, updated_at");
  if (p.error) throw p.error;
  return { ready: true, sends: (s.data ?? []) as SendRow[], progress: (p.data ?? []) as ProgressRow[] };
}

/** The walkthroughs sent to one DJ, newest first, with their progress. */
export async function walkthroughsForDj(db: Db, djId: string) {
  const { ready, sends, progress } = await listSends(db);
  const mine = new Map(progress.filter((p) => p.dj_id === djId).map((p) => [p.tour_id, p]));
  const list = sends
    .filter((s) => sentTo(s, djId) && djWalkthrough(s.tour_id))
    .sort((a, b) => b.sent_at.localeCompare(a.sent_at))
    .map((s) => ({ ...djWalkthrough(s.tour_id)!, sentAt: s.sent_at, status: (mine.get(s.tour_id)?.status ?? "new") as "new" | "started" | "done" }));
  return { ready, walkthroughs: list };
}

export async function sendWalkthrough(db: Db, tourId: string, audience: "all" | "some", djIds: string[], by: string) {
  const row = { tour_id: tourId, audience, dj_ids: audience === "all" ? [] : djIds, sent_at: new Date().toISOString(), sent_by: by, active: true };
  const { error } = await db.from("dj_walkthrough_sends").upsert(row, { onConflict: "tour_id" });
  if (error) throw error;
}

export async function stopWalkthrough(db: Db, tourId: string) {
  const { error } = await db.from("dj_walkthrough_sends").update({ active: false }).eq("tour_id", tourId);
  if (error) throw error;
}

/** Records a DJ starting or finishing a walkthrough. "done" is never turned back into "started". */
export async function recordProgress(db: Db, djId: string, tourId: string, status: "started" | "done") {
  if (status === "started") {
    const { data } = await db.from("dj_walkthrough_progress").select("status").eq("dj_id", djId).eq("tour_id", tourId).maybeSingle();
    if ((data as { status?: string } | null)?.status === "done") return;
  }
  const { error } = await db.from("dj_walkthrough_progress").upsert({ dj_id: djId, tour_id: tourId, status, updated_at: new Date().toISOString() }, { onConflict: "dj_id,tour_id" });
  if (error) throw error;
}

/** Bell notifications for the DJs a walkthrough was just sent to. Never throws. */
export async function notifyDjs(db: Db, tourId: string, audience: "all" | "some", djIds: string[]) {
  try {
    const w = djWalkthrough(tourId);
    if (!w) return;
    let q = db.from("djs").select("id, auth_user_id").not("auth_user_id", "is", null);
    if (audience === "some") q = q.in("id", djIds);
    const { data } = await q;
    const rows = ((data ?? []) as { auth_user_id: string }[]).map((d) => ({
      user_id: d.auth_user_id,
      type: "walkthrough",
      title: `New walkthrough: ${w.title}`,
      body: "The office sent you a walkthrough. Open Walkthroughs to start it.",
      entity_type: "walkthrough"
    }));
    if (rows.length) await db.from("notifications").insert(rows);
  } catch {
    // the prompt and the Walkthroughs page still show it
  }
}

export const KNOWN_IDS = new Set(DJ_WALKTHROUGHS.map((w) => w.id));
