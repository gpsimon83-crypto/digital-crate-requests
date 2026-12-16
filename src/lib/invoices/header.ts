import type { SupabaseClient } from "@supabase/supabase-js";

/** Who the invoice is for and what it's for (the printed header). */
export async function invoiceHeader(db: SupabaseClient, eventId: string) {
  const { data } = await db.from("events").select("title, event_type, event_code, starts_at, timezone, venues(name), clients(first_name, last_name, company_name, email)").eq("id", eventId).maybeSingle();
  if (!data) return null;
  const one = <T,>(v: unknown) => (Array.isArray(v) ? (v[0] as T) : (v as T)) ?? null;
  const c = one<{ first_name: string | null; last_name: string | null; company_name: string | null; email: string | null }>(data.clients);
  const venue = one<{ name: string | null }>(data.venues);
  const tz = (data.timezone as string | null) || "America/Chicago";
  return {
    title: (data.title as string | null) ?? null,
    eventType: (data.event_type as string | null) ?? null,
    eventCode: (data.event_code as string | null) ?? null,
    eventDate: data.starts_at ? new Date(data.starts_at as string).toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }) : null,
    venue: venue?.name ?? null,
    billTo: c ? c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email : null,
    billToEmail: c?.email ?? null
  };
}
