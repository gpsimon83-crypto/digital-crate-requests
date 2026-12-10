import { createClient } from "@/lib/supabase/server";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import { isStaffRole, accountRole } from "@/lib/roles";

/**
 * Read-only access to a client-portal event's GET endpoints — the actual
 * linked client, same as always, OR staff previewing what a client sees
 * (e.g. after customizing the portal hero, or to help a client over the
 * phone). Staff never gets a write path through this: every POST/PATCH
 * portal route (pay, sign, submit questionnaire, acknowledge change
 * order, night-plan edits) still calls getClientForAuthUser directly and
 * is untouched by this helper, so a staff session can look but can't act
 * on the client's behalf.
 */
export async function requirePortalReadAccess(eventId: string) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { authorized: false as const, status: 401, error: "Not signed in" };

  if (isStaffRole(accountRole(user)) && (await staffSessionMeetsMfa(supabase))) {
    const db = createAdminClient();
    const { data: event } = await db
      .from("events")
      .select("*, djs(display_name, photo_url, bio, hero_settings), venues(name), clients(*)")
      .eq("id", eventId)
      .maybeSingle();
    if (!event) return { authorized: false as const, status: 404, error: "Event not found" };
    // A test project can be worked as the advisor or billing contact (see getPortalActor).
    const acting = (event as { is_test?: boolean }).is_test ? await getPortalActor(user.id, eventId) : null;
    return {
      authorized: true as const,
      event,
      isStaffPreview: true,
      canSignPay: acting?.canSignPay ?? false,
      viaSchool: acting?.viaSchool ?? false,
      actingAs: acting?.actingAs ?? null
    };
  }

  const actor = await getPortalActor(user.id, eventId);
  if (!actor) return { authorized: false as const, status: 403, error: "No client record linked to this account" };

  const event = await getClientEvent(actor.client.id, eventId);
  if (!event) return { authorized: false as const, status: 404, error: "Event not found" };

  return { authorized: true as const, event, isStaffPreview: false, canSignPay: actor.canSignPay, viaSchool: actor.viaSchool, viewer: { id: user.id, email: user.email ?? null } };
}
