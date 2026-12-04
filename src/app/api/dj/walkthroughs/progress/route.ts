import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { djRowForUser } from "@/lib/view-as";
import { readJson } from "@/lib/security/request-context";
import { KNOWN_IDS, missingTable, recordProgress } from "@/lib/data/dj-walkthroughs";
import { errorMessage } from "@/lib/error-message";

/** The signed-in DJ started or finished a walkthrough: { tourId, status: "started" | "done" }. */
export async function POST(req: Request) {
  const {
    data: { user }
  } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const b = (await readJson(req)) as { tourId?: unknown; status?: unknown } | null;
  const tourId = typeof b?.tourId === "string" ? b.tourId : "";
  const status = b?.status === "done" ? "done" : b?.status === "started" ? "started" : null;
  if (!KNOWN_IDS.has(tourId) || !status) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const db = createAdminClient();
    const dj = await djRowForUser<{ id: string }>(db, user.id);
    if (!dj) return NextResponse.json({ ok: true, recorded: false }); // staff previewing: nothing to record
    await recordProgress(db, dj.id, tourId, status);
    return NextResponse.json({ ok: true, recorded: true });
  } catch (err) {
    if (missingTable(err)) return NextResponse.json({ ok: true, recorded: false });
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
