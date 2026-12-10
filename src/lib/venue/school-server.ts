import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeColors, normalizeMusicRules, venueTypeOf, type BrandColors, type MusicRules, type VenueType } from "./kinds";

export interface VenueKind {
  venue_type: VenueType;
  brand_colors: BrandColors;
  music_rules: MusicRules;
}

/**
 * Type, colors and music rules for these venues. Before migration 0073 has
 * run there are none: everything is then an event venue and ready is false.
 */
export async function venueKinds(db: SupabaseClient, ids: string[]): Promise<{ ready: boolean; kinds: Map<string, VenueKind> }> {
  const kinds = new Map<string, VenueKind>();
  if (!ids.length) return { ready: true, kinds };
  const { data, error } = await db.from("venues").select("id, venue_type, brand_colors, music_rules").in("id", ids);
  if (error) return { ready: false, kinds };
  for (const r of (data ?? []) as Record<string, unknown>[]) {
    kinds.set(r.id as string, { venue_type: venueTypeOf(r.venue_type), brand_colors: normalizeColors(r.brand_colors), music_rules: normalizeMusicRules(r.music_rules) });
  }
  return { ready: true, kinds };
}

/**
 * The event, when this login is a staff member of the school the event is
 * at (an active manager of a school venue whose portal is on). School staff
 * act as the client for their school's dances: contracts, payments, forms,
 * messages and the music plan.
 */
export async function schoolEventForManager(userId: string, eventId: string): Promise<{ id: string; client_id: string | null; venue_id: string; canSignPay: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  const db = createAdminClient();
  const { data: ev } = await db.from("events").select("id, client_id, venue_id").eq("id", eventId).maybeSingle();
  if (!ev?.venue_id) return null;
  const { data: link } = await db.from("venue_managers").select("id").eq("user_id", userId).eq("venue_id", ev.venue_id).eq("is_active", true).maybeSingle();
  if (!link) return null;
  // Who may sign, pay and approve (migration 0074); nobody until an admin says so.
  const { data: signer } = await db.from("venue_managers").select("can_sign_pay").eq("id", (link as { id: string }).id).maybeSingle();
  const { data: venue, error } = await db.from("venues").select("venue_type, is_active, portal_enabled").eq("id", ev.venue_id).maybeSingle();
  if (error || !venue || venue.venue_type !== "school" || !venue.is_active || !venue.portal_enabled) return null;
  return { ...(ev as { id: string; client_id: string | null; venue_id: string }), canSignPay: (signer as { can_sign_pay?: boolean } | null)?.can_sign_pay === true };
}

/** Is this event a school event: at a School venue, or a school dance. */
export async function isSchoolEvent(db: SupabaseClient, ev: { venue_id?: string | null; event_category?: string | null }): Promise<boolean> {
  if (ev.event_category === "school_dance") return true;
  if (!ev.venue_id) return false;
  return (await venueKinds(db, [ev.venue_id])).kinds.get(ev.venue_id)?.venue_type === "school";
}
