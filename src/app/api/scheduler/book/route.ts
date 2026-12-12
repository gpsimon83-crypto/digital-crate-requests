import { NextRequest, NextResponse } from "next/server";
import { slotAvailable } from "@/lib/scheduler-slots";
import { productionDeps, submitPublicRequest } from "@/lib/security/inquiry-service";
import { readJson, requestContext } from "@/lib/security/request-context";

/**
 * Public consultation-call request. The slot is held (so nobody else can
 * take it) while the person confirms their email; the call is only added
 * to the calendar, and staff alerted, after that confirmation.
 */
export async function POST(req: NextRequest) {
  const ctx = requestContext(req.headers);
  const body = await readJson(req);
  try {
    const result = await submitPublicRequest("consultation", body, { ...ctx, partner: false }, await productionDeps({ slotAvailable }));
    return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("consultation submit failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "We couldn't book that right now. Please try again in a few minutes, or email us." }, { status: 503 });
  }
}
