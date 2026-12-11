import { NextRequest, NextResponse } from "next/server";
import { radarActor } from "@/lib/radar/server";
import { clearCredentials, configureProvider, envIntegrations, IntegrationsError, SHARED_META, sharedStatuses, testProvider, type SharedId } from "@/lib/integrations/shared";
import { errorMessage } from "@/lib/error-message";

export const maxDuration = 60;

/** Staff only (owner/admin/manager, two-factor when required). DJs get 403. */
async function staff(): Promise<{ res: NextResponse } | { name: string }> {
  const actor = await radarActor(null);
  if ("error" in actor) return { res: NextResponse.json({ error: actor.error }, { status: actor.status }) };
  if (!actor.isStaff) return { res: NextResponse.json({ error: "Only admins can manage shared integrations." }, { status: 403 }) };
  return { name: actor.signedInAs };
}

export async function GET() {
  const who = await staff();
  if ("res" in who) return who.res;
  try {
    return NextResponse.json({ shared: await sharedStatuses(), app: envIntegrations() });
  } catch (err) {
    const status = err instanceof IntegrationsError ? err.status : 500;
    return NextResponse.json({ error: errorMessage(err), app: envIntegrations() }, { status });
  }
}

/** {op: "configure" | "test" | "clear", id, enabled?, options?, secrets?} */
export async function POST(req: NextRequest) {
  const who = await staff();
  if ("res" in who) return who.res;
  const body = (await req.json().catch(() => null)) as { op?: string; id?: string; enabled?: boolean; options?: Record<string, string>; secrets?: Record<string, string> } | null;
  const id = body?.id as SharedId;
  if (!body || !(id in SHARED_META)) return NextResponse.json({ error: "Unknown integration" }, { status: 400 });
  try {
    if (body.op === "configure") return NextResponse.json({ status: await configureProvider(id, { enabled: typeof body.enabled === "boolean" ? body.enabled : undefined, options: body.options, secrets: body.secrets }, who.name) });
    if (body.op === "test") return NextResponse.json({ status: await testProvider(id) });
    if (body.op === "clear") return NextResponse.json({ status: await clearCredentials(id, who.name) });
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    const status = err instanceof IntegrationsError ? err.status : 500;
    return NextResponse.json({ error: errorMessage(err) }, { status });
  }
}
