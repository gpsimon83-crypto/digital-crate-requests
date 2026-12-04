import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { djRowForUser } from "@/lib/view-as";
import { walkthroughsForDj } from "@/lib/data/dj-walkthroughs";
import { errorMessage } from "@/lib/error-message";

/** The walkthroughs the office sent to the signed-in DJ, newest first. */
export async function GET() {
  const {
    data: { user }
  } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const db = createAdminClient();
    const dj = await djRowForUser<{ id: string }>(db, user.id);
    if (!dj) return NextResponse.json({ ready: true, walkthroughs: [] });
    return NextResponse.json(await walkthroughsForDj(db, dj.id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
