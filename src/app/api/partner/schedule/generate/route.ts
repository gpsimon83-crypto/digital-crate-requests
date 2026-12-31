import { NextResponse } from "next/server";
import { isPartnerRequest } from "@/lib/security/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadMonth, saveDraft } from "@/lib/schedule/data";
import { recordRun } from "@/lib/agents/runs";
import { authEmails, validMonth } from "@/lib/schedule/guard";
import { errorMessage } from "@/lib/error-message";

// Reading the members area can take a while (two months of the shared calendar).
export const maxDuration = 60;

/** The members-area "Generate Draft" button (site admins only, checked there). Makes a draft; confirms nothing. */
export async function POST(req: Request) {
  if (!isPartnerRequest(req.headers)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { month?: string; actor?: string };
  if (!validMonth(b.month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const actor = typeof b.actor === "string" ? b.actor.slice(0, 120) : "members";
  const db = createAdminClient();
  const started = new Date().toISOString();
  try {
    const m = await loadMonth(db, b.month, await authEmails(db));
    const { counts } = await saveDraft(db, b.month, m, actor);
    await recordRun("booking", "ok", `Draft for ${b.month} (from the members area): ${counts.proposed} proposed, ${counts.open} open.`, { startedAt: started, meta: { month: b.month, counts } });
    return NextResponse.json({ ok: true, ...counts });
  } catch (err) {
    const msg = errorMessage(err);
    await recordRun("booking", "error", `Draft for ${b.month} (from the members area) failed.`, { error: msg, startedAt: started });
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
