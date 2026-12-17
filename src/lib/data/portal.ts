import { createAdminClient } from "@/lib/supabase/admin";
import { accountRole, isStaffRole } from "@/lib/roles";

/**
 * Links the authenticated user to their existing `clients` row, matched by
 * the AUTHENTICATED session's verified email (never anything user-
 * submitted) — the same trust boundary Supabase Auth's own email
 * verification already provides, so a client record can only be claimed
 * by someone who actually owns that inbox.
 *
 * Idempotent: already-linked-to-this-user is a no-op success. Linked to a
 * different user is left alone (returns null, caller shows a generic
 * "contact us" state rather than exposing that the email is taken).
 */
export async function linkClientToAuthUser(userId: string, email: string) {
  const db = createAdminClient();

  const { data: existing } = await db.from("clients").select("id, auth_user_id").eq("auth_user_id", userId).maybeSingle();
  if (existing) return existing.id;

  // Emails are matched without regard to letter case (Gpsimon@Yahoo.com = gpsimon@yahoo.com).
  const exact = email.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: match } = await db
    .from("clients")
    .select("id, auth_user_id")
    .ilike("email", exact)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!match || match.auth_user_id) return null;

  const { data: updated, error } = await db
    .from("clients")
    .update({ auth_user_id: userId })
    .eq("id", match.id)
    .select("id")
    .single();
  if (error) throw error;
  return updated.id;
}

export async function getClientForAuthUser(userId: string) {
  const db = createAdminClient();
  const { data, error } = await db.from("clients").select("*").eq("auth_user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Who this login is for one event: the client's own login (may do
 * everything), or a staff member of the school the event is at
 * (lib/venue/school-server), who may sign, pay and approve only when an
 * admin has ticked "Can sign & pay" for them.
 */
export type TestRole = "advisor" | "billing";

export async function getPortalActor(
  userId: string,
  eventId: string
): Promise<{ client: NonNullable<Awaited<ReturnType<typeof getClientForAuthUser>>>; viaSchool: boolean; canSignPay: boolean; actingAs?: { role: TestRole; label: string } } | null> {
  const acting = await staffActingOnTest(userId, eventId);
  if (acting) return acting;
  let own = await getClientForAuthUser(userId);
  if (!own) {
    // A client who came straight to an event link (email) without opening /portal first:
    // link their verified email to their client record now, as /api/portal/me would.
    try {
      const admin = createAdminClient().auth?.admin;
      const u = admin ? (await admin.getUserById(userId)).data?.user : null;
      if (u?.email && u.email_confirmed_at && !isStaffRole(accountRole(u))) {
        if (await linkClientToAuthUser(userId, u.email)) own = await getClientForAuthUser(userId);
      }
    } catch {
      // Couldn't look the login up: carry on as not linked.
    }
  }
  if (own) {
    const mine = await getClientEvent(own.id, eventId);
    if (mine) return { client: own, viaSchool: false, canSignPay: true };
  }
  const { schoolEventForManager } = await import("@/lib/venue/school-server");
  const ev = await schoolEventForManager(userId, eventId);
  if (!ev?.client_id) return own ? { client: own, viaSchool: false, canSignPay: true } : null;
  const db = createAdminClient();
  const { data } = await db.from("clients").select("*").eq("id", ev.client_id).maybeSingle();
  if (!data) return own ? { client: own, viaSchool: false, canSignPay: true } : null;
  return { client: data, viaSchool: true, canSignPay: ev.canSignPay };
}

/** The client this login acts as for one event (see getPortalActor). */
export async function getPortalClient(userId: string, eventId: string) {
  return (await getPortalActor(userId, eventId))?.client ?? null;
}

export async function listClientEvents(clientId: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("events")
    .select("*, djs(display_name, photo_url, bio, hero_settings), venues(name)")
    .eq("client_id", clientId)
    .order("starts_at", { ascending: true });
  if (error) throw error;
  return data;
}

export async function getClientEvent(clientId: string, eventId: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("events")
    .select("*, djs(display_name, photo_url, bio, hero_settings), venues(name)")
    .eq("id", eventId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateClientEventNight(
  clientId: string,
  eventId: string,
  updates: {
    must_play?: unknown;
    do_not_play?: unknown;
    special_requests?: string;
    wedding_music_plan?: unknown;
    vendor_contacts?: unknown;
    day_timeline?: unknown;
    weather_backup_plan?: string | null;
    vendor_meal_count?: number | null;
    venue_load_in_notes?: string | null;
  }
) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("events")
    .update(updates)
    .eq("id", eventId)
    .eq("client_id", clientId) // ownership check baked into the write itself
    .select()
    .maybeSingle();
  if (error) throw error;
  return data;
}


/**
 * Test projects only (events.is_test): staff previewing the client portal can
 * act as the school advisor (no signing or paying) or the billing contact
 * (signs and pays), chosen in the preview banner (cookie dcdj_test_role).
 * Real projects stay read-only in preview.
 */
async function staffActingOnTest(userId: string, eventId: string) {
  try {
    const { cookies } = await import("next/headers");
    const role = (await cookies()).get("dcdj_test_role")?.value;
    if (role !== "advisor" && role !== "billing") return null;
    const db = createAdminClient();
    const { data: ev } = await db.from("events").select("client_id, is_test, billing_contact").eq("id", eventId).maybeSingle();
    if (!ev?.is_test || !ev.client_id) return null;
    const { data: u } = await db.auth.admin.getUserById(userId);
    const { accountRole, isStaffRole } = await import("@/lib/roles");
    if (!isStaffRole(accountRole(u?.user))) return null;
    const { data: client } = await db.from("clients").select("*").eq("id", ev.client_id).maybeSingle();
    if (!client) return null;
    const billing = (ev.billing_contact ?? null) as { name?: string } | null;
    const label = role === "billing" ? `${billing?.name || "Billing contact"} (billing contact, test)` : `${[client.first_name, client.last_name].filter(Boolean).join(" ") || "School advisor"} (advisor, test)`;
    return { client, viaSchool: true, canSignPay: role === "billing", actingAs: { role: role as TestRole, label } };
  } catch {
    return null;
  }
}
