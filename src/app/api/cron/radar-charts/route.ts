import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/cron-auth";
import { syncAppleMusic, loadIntegrations } from "@/lib/integrations/shared";
import { errorMessage } from "@/lib/error-message";

/** Daily: refresh the shared Apple Music chart for Drive Radar (Radar also refreshes it on load when stale). */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const cfg = await loadIntegrations();
    if (cfg.apple_music && !cfg.apple_music.enabled) return NextResponse.json({ skipped: "Apple Music Charts is off" });
    const s = await syncAppleMusic();
    return NextResponse.json({ status: s.status, detail: s.detail });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
