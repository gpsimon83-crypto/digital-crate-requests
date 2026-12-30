import { NextRequest, NextResponse } from "next/server";
import { isPartnerRequest } from "@/lib/security/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { validMonth } from "@/lib/schedule/guard";

/** For the members-area panel: counts only (no names or notes). */
export async function GET(req: NextRequest) {
  if (!isPartnerRequest(req.headers)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const month = req.nextUrl.searchParams.get("month");
  if (!validMonth(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const { data, error } = await createAdminClient().from("schedule_drafts").select("generated_at, counts").eq("month", month).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 503 });
  if (!data) return NextResponse.json({ draft: null });
  const d = data as { generated_at: string; counts: Record<string, number> };
  const label = new Date(d.generated_at).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return NextResponse.json({ draft: { ...d.counts, generated_label: label } });
}
