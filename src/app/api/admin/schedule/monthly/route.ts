import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner, validMonth, authEmails } from "@/lib/schedule/guard";
import { loadMonth, saveDraft } from "@/lib/schedule/data";
import { approveMonth } from "@/lib/schedule/approve";
import { recordRun } from "@/lib/agents/runs";
import { errorMessage } from "@/lib/error-message";

// Reading the members area can take a while (two months of the shared calendar).
export const maxDuration = 60;

/** The month's current draft (no members-area call: instant). */
export async function GET(req: NextRequest) {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const month = req.nextUrl.searchParams.get("month");
  if (!validMonth(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const db = createAdminClient();
  const [draft, items, djs, links, venues] = await Promise.all([
    db.from("schedule_drafts").select("*").eq("month", month).maybeSingle(),
    db.from("schedule_items").select("*").eq("month", month).order("shift_date").order("starts_at"),
    db.from("djs").select("id, display_name, is_test").order("display_name"),
    db.from("dj_hub_links").select("dj_id, wp_user_id"),
    db.from("venues").select("id, name").eq("is_active", true).order("name")
  ]);
  for (const r of [draft, items, djs, links, venues]) if (r.error) return NextResponse.json({ error: r.error.message, setup: /relation .* does not exist|schema cache/i.test(r.error.message) }, { status: 503 });
  const linked = new Set(((links.data ?? []) as { dj_id: string }[]).map((l) => l.dj_id));
  return NextResponse.json({
    month,
    draft: draft.data ?? null,
    items: items.data ?? [],
    djs: ((djs.data ?? []) as { id: string; display_name: string; is_test: boolean | null }[]).filter((d) => !d.is_test).map((d) => ({ id: d.id, name: d.display_name, linked: linked.has(d.id) })),
    venues: venues.data ?? []
  });
}

/** generate: make the draft (suggestions only). approve: recheck and confirm through the existing workflow. */
export async function POST(req: NextRequest) {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const body = (await req.json().catch(() => ({}))) as { action?: string; month?: string; keys?: string[] };
  if (!validMonth(body.month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const db = createAdminClient();
  const started = new Date().toISOString();
  if (body.action === "generate") {
    try {
      const m = await loadMonth(db, body.month, await authEmails(db));
      const { counts } = await saveDraft(db, body.month, m, who.label);
      const warn = m.needs.feedProblems.length || m.needs.unlinkedDjs.length;
      await recordRun("booking", warn ? "warning" : "ok", `Draft for ${body.month}: ${counts.proposed} proposed, ${counts.open} open, ${counts.already} already confirmed or tagged.`, { startedAt: started, meta: { month: body.month, counts } });
      await recordRun("hub_link", "ok", `Read ${body.month} from the members area.`, { startedAt: started });
      return NextResponse.json({ ok: true, counts, needs: m.needs });
    } catch (err) {
      const msg = errorMessage(err);
      await recordRun(/members area/i.test(msg) ? "hub_link" : "booking", "error", `Draft for ${body.month} failed.`, { error: msg, startedAt: started });
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }
  if (body.action === "approve") {
    try {
      const results = await approveMonth(db, body.month, who, Array.isArray(body.keys) ? body.keys : undefined);
      const bad = results.filter((r) => !r.ok).length;
      await recordRun("booking", bad ? "warning" : "ok", `Approved ${body.month}: ${results.length - bad} confirmed, ${bad} held back by the recheck.`, { startedAt: started, meta: { month: body.month } });
      return NextResponse.json({ ok: true, results });
    } catch (err) {
      const msg = errorMessage(err);
      await recordRun("booking", "error", `Approving ${body.month} failed.`, { error: msg, startedAt: started });
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
