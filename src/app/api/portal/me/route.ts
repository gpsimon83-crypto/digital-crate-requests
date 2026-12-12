import { NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { createClient } from "@/lib/supabase/server";
import { linkClientToAuthUser, getClientForAuthUser, listClientEvents } from "@/lib/data/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { isStaffRole, accountRole } from "@/lib/roles";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { nextStepFor } from "@/lib/portal-next-step";

/** Upcoming and undated projects (plus the last two weeks), each with the client's next step. */
async function staffDirectory() {
  const db = createAdminClient();
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  const { data } = await db
    .from("events")
    .select("id, title, status, starts_at, venue_id, event_category, event_type, package_id, package_snapshot, quoted_amount, final_amount, contract_status, is_test, clients(first_name, last_name, company_name), venues(name)")
    .neq("status", "declined")
    .neq("event_type", "consultation")
    .or(`starts_at.gte.${since},starts_at.is.null`)
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(40);
  const rows = (data ?? []) as unknown as (Parameters<typeof nextStepFor>[1] & { title: string | null; is_test: boolean | null; event_type: string | null; clients: { first_name: string | null; last_name: string | null; company_name: string | null } | null; venues: { name: string | null } | null })[];
  return Promise.all(
    rows.map(async (e) => ({
      id: e.id,
      title: e.title,
      status: e.status,
      startsAt: e.starts_at,
      isTest: !!e.is_test,
      client: e.clients ? e.clients.company_name || [e.clients.first_name, e.clients.last_name].filter(Boolean).join(" ") : null,
      venue: e.venues?.name ?? null,
      next: await nextStepFor(db, e).catch(() => null)
    }))
  );
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  try {
    if (!user.email) throw new Error("Account has no email on file");
    // Only an address the person has proven they own can claim a client
    // record (protects clients even if email confirmation is ever switched
    // off in Supabase Auth settings).
    if (user.email_confirmed_at) await linkClientToAuthUser(user.id, user.email);

    // Staff opening the portal get the client portals to look at (read-only previews), never a dead end.
    const staff = isStaffRole(accountRole(user)) && (await staffSessionMeetsMfa(supabase));
    const client = await getClientForAuthUser(user.id);
    if (!client) {
      return NextResponse.json({ user: { email: user.email }, client: null, events: [], staff: staff ? await staffDirectory() : null });
    }

    const db = createAdminClient();
    const events = await listClientEvents(client.id);
    const withSteps = await Promise.all((events ?? []).map(async (e) => ({ ...e, next: await nextStepFor(db, e).catch(() => null) })));
    const { data: ps } = await db.from("platform_settings").select("portal_theme_by_category").eq("id", true).maybeSingle();
    const portalThemeByCategory = ((ps as { portal_theme_by_category?: Record<string, string> } | null)?.portal_theme_by_category ?? {}) as Record<string, string>;
    return NextResponse.json({ user: { email: user.email }, client, events: withSteps, portalThemeByCategory, staff: staff ? await staffDirectory() : null });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
