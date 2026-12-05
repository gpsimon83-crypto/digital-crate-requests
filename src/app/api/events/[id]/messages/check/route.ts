import { NextRequest, NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/require-event-access";
import { getEmailAccountWithSecretForDj } from "@/lib/data/email-accounts";
import { checkMailbox } from "@/lib/email-inbox";
import { errorMessage } from "@/lib/error-message";

export const maxDuration = 60;

/**
 * Checks the project DJ's mailbox for new replies now, instead of waiting for
 * the daily sweep. Runs when a thread is opened and from "Check for replies".
 * At most once a minute per mailbox.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!access.event.dj_id) return NextResponse.json({ checked: false, found: 0, reason: "no_dj" });
  try {
    const account = await getEmailAccountWithSecretForDj(access.event.dj_id);
    if (!account) return NextResponse.json({ checked: false, found: 0, reason: "no_mailbox" });
    if (account.lastCheckedAt && Date.now() - new Date(account.lastCheckedAt).getTime() < 60_000) {
      return NextResponse.json({ checked: false, found: 0, reason: "recent", lastCheckedAt: account.lastCheckedAt });
    }
    const found = await checkMailbox(account);
    return NextResponse.json({ checked: true, found, lastCheckedAt: new Date().toISOString() });
  } catch (err) {
    return NextResponse.json({ checked: false, found: 0, error: `Couldn't reach the DJ's mailbox — ${errorMessage(err)}` }, { status: 502 });
  }
}
