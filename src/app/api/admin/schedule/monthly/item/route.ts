import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner, validMonth } from "@/lib/schedule/guard";
import { loadMonth } from "@/lib/schedule/data";
import { checkManualPick } from "@/lib/schedule/engine";
import { errorMessage } from "@/lib/error-message";

// Reading the members area can take a while (two months of the shared calendar).
export const maxDuration = 60;

/**
 * Staff changes to one night: lock, unlock, swap the DJ (checked at once
 * against availability, N/A posts and every other booking), or clear it.
 * A swap locks the night so a regenerate keeps it.
 */
export async function PATCH(req: NextRequest) {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const b = (await req.json().catch(() => ({}))) as { month?: string; key?: string; action?: string; djId?: string | null; force?: boolean };
  if (!validMonth(b.month) || typeof b.key !== "string") return NextResponse.json({ error: "Missing month or night." }, { status: 400 });
  const db = createAdminClient();
  const { data: row, error } = await db.from("schedule_items").select("*").eq("month", b.month).eq("shift_key", b.key).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 503 });
  if (!row) return NextResponse.json({ error: "That night isn't in this month's draft. Generate the draft first." }, { status: 404 });
  const r = row as { status: string; dj_id: string | null };
  if (r.status === "already" || r.status === "approved") return NextResponse.json({ error: "This night is already confirmed; change it in the Availability Hub." }, { status: 409 });
  const now = new Date().toISOString();
  const save = async (patch: Record<string, unknown>) => {
    const { error: uErr } = await db.from("schedule_items").update({ ...patch, updated_at: now, updated_by: who.label }).eq("month", b.month!).eq("shift_key", b.key!);
    if (uErr) throw uErr;
  };
  try {
    if (b.action === "lock") { await save({ locked: true }); return NextResponse.json({ ok: true }); }
    if (b.action === "unlock") { await save({ locked: false }); return NextResponse.json({ ok: true }); }
    if (b.action === "clear") { await save({ dj_id: null, backup_dj_id: null, status: "open", locked: true, reasons: [{ code: "manual", text: "Left open by staff." }], blockers: [] }); return NextResponse.json({ ok: true }); }
    if (b.action === "swap" && typeof b.djId === "string") {
      const m = await loadMonth(db, b.month);
      const { data: all } = await db.from("schedule_items").select("shift_key, dj_id, status").eq("month", b.month);
      const draft = ((all ?? []) as { shift_key: string; dj_id: string | null; status: string }[]).map((x) => ({ key: x.shift_key, djId: x.status === "proposed" || x.status === "approved" ? x.dj_id : null }));
      const el = checkManualPick(m.input, b.key, b.djId, draft);
      if (!el.ok) return NextResponse.json({ ok: false, conflict: el.why[0]?.text ?? el.label, label: el.label }, { status: 409 });
      const name = m.djNames.get(b.djId) ?? "DJ";
      await save({ dj_id: b.djId, status: "proposed", locked: true, availability: el.label, reasons: [{ code: "manual", text: `Picked by staff: ${name}.` }, ...el.why], blockers: [] });
      return NextResponse.json({ ok: true, availability: el.label, notes: el.why.map((w) => w.text) });
    }
    return NextResponse.json({ error: "Unknown change" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
