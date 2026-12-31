import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireScheduleOwner, authEmails } from "@/lib/schedule/guard";
import { fetchHubMonth } from "@/lib/schedule/hub";
import { errorMessage } from "@/lib/error-message";

// Reading the members area can take a while (two months of the shared calendar).
export const maxDuration = 60;

/** Members-area accounts and CRM DJs, with suggested pairs (same email). Staff confirm each link. */
export async function GET() {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const db = createAdminClient();
  try {
    const month = new Date().toISOString().slice(0, 7);
    const [hub, djs, links, emails] = await Promise.all([fetchHubMonth(month), db.from("djs").select("id, display_name, auth_user_id, is_test").order("display_name"), db.from("dj_hub_links").select("dj_id, wp_user_id"), authEmails(db)]);
    if (djs.error) throw djs.error;
    if (links.error) throw links.error;
    const linkRows = (links.data ?? []) as { dj_id: string; wp_user_id: number }[];
    const djRows = ((djs.data ?? []) as { id: string; display_name: string; auth_user_id: string | null; is_test: boolean | null }[]).filter((d) => !d.is_test);
    const accounts = hub.roster.map((r) => {
      const linked = linkRows.find((l) => Number(l.wp_user_id) === r.wp_user_id);
      const suggestion = linked ? null : djRows.find((d) => d.auth_user_id && emails.get(d.auth_user_id) === r.email && !linkRows.some((l) => l.dj_id === d.id));
      return { wp_user_id: r.wp_user_id, name: r.name, email: r.email, linkedDjId: linked?.dj_id ?? null, suggestedDjId: suggestion?.id ?? null };
    });
    return NextResponse.json({ accounts, djs: djRows.map((d) => ({ id: d.id, name: d.display_name })) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const who = await requireScheduleOwner();
  if (who instanceof NextResponse) return who;
  const b = (await req.json().catch(() => ({}))) as { djId?: string; wpUserId?: number; unlink?: boolean };
  const db = createAdminClient();
  if (b.unlink && b.djId) {
    const { error } = await db.from("dj_hub_links").delete().eq("dj_id", b.djId);
    return error ? NextResponse.json({ error: error.message }, { status: 503 }) : NextResponse.json({ ok: true });
  }
  if (!b.djId || !Number.isInteger(b.wpUserId) || (b.wpUserId ?? 0) <= 0) return NextResponse.json({ error: "Pick a DJ and an account." }, { status: 400 });
  await db.from("dj_hub_links").delete().eq("wp_user_id", b.wpUserId!);
  const { error } = await db.from("dj_hub_links").upsert({ dj_id: b.djId, wp_user_id: b.wpUserId, linked_by: who.userId, linked_at: new Date().toISOString() }, { onConflict: "dj_id" });
  return error ? NextResponse.json({ error: error.message }, { status: 503 }) : NextResponse.json({ ok: true });
}
