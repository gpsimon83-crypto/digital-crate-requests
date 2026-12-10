import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { audit, cleanText, requireVenueAccess } from "@/lib/venue/server";
import { venueKinds } from "@/lib/venue/school-server";
import { createInquiry } from "@/lib/data/inquiries";
import { alertStaffOfSubmission } from "@/lib/notify-submission";
import { phoneProblem } from "@/lib/phone";
import { SCHOOL_DANCE_TYPES } from "@/lib/venue/kinds";

/**
 * School portal → Request a date. Becomes a lead in All Projects, at the
 * school, under the school's usual contact (or the staff member asking),
 * and alerts the office like a website inquiry.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const access = await requireVenueAccess(typeof body.venueId === "string" ? body.venueId : null);
  if (access instanceof NextResponse) return access;
  const { venue, user, preview } = access;
  if (preview) return NextResponse.json({ error: "This is a preview. Only the school's own staff can request dates." }, { status: 403 });

  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  if (!date || date < today) return NextResponse.json({ error: "Pick a date that hasn't passed." }, { status: 400 });
  const danceType = typeof body.danceType === "string" && SCHOOL_DANCE_TYPES.includes(body.danceType) ? body.danceType : "Other school event";
  const notes = cleanText(body.notes, 1000) ?? "";
  const guests = Number.isFinite(Number(body.guests)) && Number(body.guests) > 0 ? Math.min(Math.round(Number(body.guests)), 20000) : undefined;

  try {
    const db = createAdminClient();
    const { kinds } = await venueKinds(db, [venue.id]);
    if (kinds.get(venue.id)?.venue_type !== "school") return NextResponse.json({ error: "Only schools can request dances here." }, { status: 400 });

    // Who it's under: the school's usual contact if it has booked before, otherwise the staff member asking.
    const { data: prior } = await db.from("events").select("client_id, clients(first_name, last_name, company_name, email, phone)").eq("venue_id", venue.id).not("client_id", "is", null).order("created_at", { ascending: false }).limit(1);
    const usual = prior?.[0] ? (Array.isArray(prior[0].clients) ? prior[0].clients[0] : prior[0].clients) : null;
    const { data: me } = await db.from("venue_managers").select("full_name, phone, email").eq("user_id", user.id).eq("venue_id", venue.id).maybeSingle();
    const name = usual ? [usual.first_name, usual.last_name].filter(Boolean).join(" ") || usual.company_name || venue.name : me?.full_name || venue.name;
    const email = usual?.email || me?.email || user.email;
    const phone = usual?.phone || me?.phone || (typeof body.phone === "string" ? body.phone.trim() : "");
    if (!email) return NextResponse.json({ error: "Your login has no email address. Contact Digital Crate DJs." }, { status: 400 });
    if (phoneProblem(phone)) return NextResponse.json({ error: "Add a phone number we can reach you at.", needPhone: true }, { status: 400 });

    const event = await createInquiry({
      name,
      email,
      phone,
      eventDate: date,
      eventType: `School Dance · ${danceType}`,
      venueName: venue.name,
      expectedGuests: guests,
      message: [`Requested in the School portal by ${me?.full_name || user.email}${me?.full_name && user.email ? ` (${user.email})` : ""}.`, notes].filter(Boolean).join("\n\n"),
      source: "School portal"
    });
    await db.from("events").update({ venue_id: venue.id }).eq("id", event.id);
    if (!usual && event.client_id) await db.from("clients").update({ company_name: venue.name }).eq("id", event.client_id).is("company_name", null);
    if (me && !me.phone && phone) await db.from("venue_managers").update({ phone }).eq("user_id", user.id).eq("venue_id", venue.id);

    await audit(venue.id, user, "school.date_requested", { date, danceType, eventId: event.id });
    await alertStaffOfSubmission({
      title: `${venue.name} asked for a ${danceType}`,
      body: `${date}${guests ? ` · about ${guests} students` : ""}. Requested in the School portal.${notes ? `\n\n${notes}` : ""}`,
      eventId: event.id,
      origin: req.nextUrl.origin
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
