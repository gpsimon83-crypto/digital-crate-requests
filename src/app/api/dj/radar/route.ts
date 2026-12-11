import { NextRequest, NextResponse } from "next/server";
import { radarActor, crateRequestsFor } from "@/lib/radar/server";
import { radarStore, missingTables } from "@/lib/radar/store";
import { applyAction, applyOfficeAction, RadarError } from "@/lib/radar/actions";
import { effectiveSettings, normalizeState, type RadarData } from "@/lib/radar/state";
import { errorMessage } from "@/lib/error-message";
import { refreshStaleSharedCharts, sharedStatuses, toSharedSources } from "@/lib/integrations/shared";

/** Shared feeds for the strip in Radar. Never fails the page. */
async function shared() {
  try {
    await refreshStaleSharedCharts();
    return toSharedSources(await sharedStatuses());
  } catch {
    return [];
  }
}

export const maxDuration = 60;

const MIGRATION = "DJ Drive Radar needs migration 0081 (supabase/migrations/0081_dj_drive_radar.sql). Ask the office to run it in Supabase.";
const MIGRATION_0082 = "Office settings and shared charts need migration 0082 (supabase/migrations/0082_drive_radar_office.sql). Run it in Supabase.";
const OFF = "Drive Radar is turned off for DJs right now. Ask the office.";

const needs0082 = (err: unknown) => /radar_settings|dj_id.*null|null value in column "dj_id"/i.test(String((err as { message?: string })?.message ?? err));

/**
 * Everything Drive Radar shows. A DJ gets their own; staff get the DJ they
 * picked (?djId=), plus the office settings and every DJ for the picker.
 */
export async function GET(req: NextRequest) {
  const actor = await radarActor(req.nextUrl.searchParams.get("djId"));
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  const store = radarStore();
  const org = await store.loadOrg();
  // Runs before office snapshots are read, so a fresh Apple Music pull shows on this load.
  const sharedSources = await shared();
  if (!actor.isStaff && !org.enabledForDjs) return NextResponse.json({ error: OFF, off: true }, { status: 403 });
  const who = { name: actor.name, isStaff: actor.isStaff, djId: actor.djId, djs: actor.djs ?? null, ownDjId: actor.ownDjId ?? null };
  if (!actor.djId) {
    const data: RadarData = { tracks: [], snapshots: await store.officeSnapshots(), state: normalizeState(null), crateRequests: [], ready: true, org, shared: sharedSources, notice: "Pick a DJ to open their Drive Radar." };
    return NextResponse.json({ data, dj: who });
  }
  try {
    const [{ tracks, snapshots, state }, office, crateRequests] = await Promise.all([store.load(actor.djId), store.officeSnapshots(), crateRequestsFor(actor.djId).catch(() => [])]);
    // The DJ's own snapshot wins over the office's for the same chart and week.
    const own = new Set(snapshots.map((s) => `${s.source}::${s.chart}::${s.territory}::${s.date}`));
    const merged = [...snapshots, ...office.filter((s) => !own.has(`${s.source}::${s.chart}::${s.territory}::${s.date}`))];
    const data: RadarData = { tracks, snapshots: merged, state: { ...state, settings: effectiveSettings(state.settings, org) }, crateRequests, ready: true, org, shared: sharedSources };
    return NextResponse.json({ data, dj: who });
  } catch (err) {
    if (missingTables(err)) {
      const data: RadarData = { tracks: [], snapshots: [], state: normalizeState(null), crateRequests: [], ready: false, notice: MIGRATION, org, shared: sharedSources };
      return NextResponse.json({ data, dj: who });
    }
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/** One change. Office actions (org.*, office.*) are for staff only. See lib/radar/actions. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Expected JSON" }, { status: 400 });
  const actor = await radarActor(typeof body.djId === "string" ? body.djId : null);
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  const store = radarStore();
  const op = String(body.op ?? "");
  try {
    if (op.startsWith("org.") || op.startsWith("office.")) {
      if (!actor.isStaff) return NextResponse.json({ error: "Only admins can change Drive Radar's office settings." }, { status: 403 });
      return NextResponse.json(await applyOfficeAction(store, body, actor.signedInAs));
    }
    if (!actor.isStaff && !(await store.loadOrg()).enabledForDjs) return NextResponse.json({ error: OFF, off: true }, { status: 403 });
    if (!actor.djId) return NextResponse.json({ error: "Pick a DJ first." }, { status: 400 });
    return NextResponse.json(await applyAction(store, actor.djId, body, new Date(), { isStaff: actor.isStaff }));
  } catch (err) {
    if (err instanceof RadarError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (missingTables(err)) return NextResponse.json({ error: MIGRATION }, { status: 503 });
    if (needs0082(err)) return NextResponse.json({ error: MIGRATION_0082 }, { status: 503 });
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
