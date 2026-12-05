import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/cron-auth";
import { listAllEmailAccountsWithSecret } from "@/lib/data/email-accounts";
import { checkMailbox } from "@/lib/email-inbox";

/**
 * Daily sweep of every connected DJ mailbox (see vercel.json). Threads are
 * also checked whenever someone opens one (POST /api/events/[id]/messages/check),
 * so replies don't wait for this. See lib/email-inbox for what gets filed.
 */
export async function GET(req: NextRequest) {
  // Vercel Cron sends this header when CRON_SECRET is set in the project's environment.
  if (!cronAuthorized(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accounts = await listAllEmailAccountsWithSecret();
  const results: { djId: string; checked: boolean; found: number; error?: string }[] = [];
  for (const account of accounts) {
    try {
      results.push({ djId: account.djId, checked: true, found: await checkMailbox(account) });
    } catch (err) {
      results.push({ djId: account.djId, checked: false, found: 0, error: err instanceof Error ? err.message : "Unknown error" });
    }
  }
  return NextResponse.json({ results });
}
