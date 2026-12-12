import { createClient } from "@/lib/supabase/server";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import type { PlanEvent } from "./view";

/**
 * Who may change a plan: the client, or school staff at the event's school
 * (saving choices and booking a call). Signing and paying also need
 * "Can sign & pay". Staff previews are read-only and never get here.
 */
export async function planActor(eventId: string): Promise<{ error: string; status: number } | { userId: string; email: string | null; canSignPay: boolean; clientName: string; clientEmail: string | null; event: PlanEvent }> {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 };
  const actor = await getPortalActor(user.id, eventId);
  if (!actor) return { error: "No client record linked to this account", status: 403 };
  const event = (await getClientEvent(actor.client.id, eventId)) as PlanEvent | null;
  if (!event) return { error: "Event not found", status: 404 };
  const c = actor.client as { first_name?: string | null; last_name?: string | null; email?: string | null };
  return { userId: user.id, email: user.email ?? null, canSignPay: actor.canSignPay, clientName: [c.first_name, c.last_name].filter(Boolean).join(" ") || (c.email ?? "Client"), clientEmail: c.email ?? null, event };
}
