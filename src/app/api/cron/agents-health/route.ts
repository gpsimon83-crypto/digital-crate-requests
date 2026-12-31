import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/cron-auth";
import { runHealthChecks } from "@/lib/agents/health";

// Reading the members area can take a while.
export const maxDuration = 60;

/** Daily agents health check (vercel.json): problems show on the Agents page and alert the owner. */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const checks = await runHealthChecks();
  return NextResponse.json({ ok: checks.every((c) => c.ok), checks });
}
