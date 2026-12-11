import { NextRequest, NextResponse } from "next/server";
import { radarDj, crateRequestsFor } from "@/lib/radar/server";
import { radarStore, missingTables } from "@/lib/radar/store";
import { applyAction, RadarError } from "@/lib/radar/actions";
import { normalizeState, type RadarData } from "@/lib/radar/state";
import { errorMessage } from "@/lib/error-message";

export const maxDuration = 60;

const MIGRATION = "DJ Drive Radar needs migration 0081 (supabase/migrations/0081_dj_drive_radar.sql). Ask the office to run it in Supabase.";

/** Everything Drive Radar shows, for the signed-in DJ only. */
export async function GET() {
  const dj = await radarDj();
  if ("error" in dj) return NextResponse.json({ error: dj.error }, { status: dj.status });
  try {
    const [{ tracks, snapshots, state }, crateRequests] = await Promise.all([radarStore().load(dj.id), crateRequestsFor(dj.id).catch(() => [])]);
    const data: RadarData = { tracks, snapshots, state, crateRequests, ready: true };
    return NextResponse.json({ data, dj: { name: dj.name } });
  } catch (err) {
    if (missingTables(err)) {
      const data: RadarData = { tracks: [], snapshots: [], state: normalizeState(null), crateRequests: [], ready: false, notice: MIGRATION };
      return NextResponse.json({ data, dj: { name: dj.name } });
    }
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** One change (import, correction, queue mark, pool check, settings…). See lib/radar/actions. */
export async function POST(req: NextRequest) {
  const dj = await radarDj();
  if ("error" in dj) return NextResponse.json({ error: dj.error }, { status: dj.status });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected JSON" }, { status: 400 });
  try {
    return NextResponse.json(await applyAction(radarStore(), dj.id, body));
  } catch (err) {
    if (err instanceof RadarError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (missingTables(err)) return NextResponse.json({ error: MIGRATION }, { status: 503 });
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
