import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWork } from "@/lib/require-work";
import { requireAuth } from "@/lib/require-auth";
import { currentUser, isVenueUser } from "@/lib/venue/server";
import { guessVenueType, venueTypeOf } from "@/lib/venue/kinds";

export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  // Venue partner logins only ever see their own venue (via /api/venue/*).
  if (isVenueUser(await currentUser())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const db = createAdminClient();
    const { data, error } = await db.from("venues").select("id, name, location").order("name");
    if (error) throw error;
    // Each venue's type (migration 0073), when the column is there.
    const { data: types } = await db.from("venues").select("id, venue_type");
    const typeOf = new Map(((types ?? []) as { id: string; venue_type: string }[]).map((t) => [t.id, t.venue_type]));
    return NextResponse.json({ venues: (data ?? []).map((v) => ({ ...v, venue_type: typeOf.get(v.id) ?? null })) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireWork();
  if (denied) return denied;

  const body = await req.json();
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 160) : "";
  const location = typeof body.location === "string" ? body.location.trim().slice(0, 240) : "";
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  try {
    const db = createAdminClient();
    const { data, error } = await db.from("venues").insert({ name, location: location || null }).select().single();
    if (error) throw error;
    {
      const venue_type = body.venueType !== undefined ? venueTypeOf(body.venueType) : guessVenueType(name);
      const { error: typeErr } = await db.from("venues").update({ venue_type, venue_type_set: true }).eq("id", data.id);
      if (!typeErr) Object.assign(data, { venue_type });
    }
    return NextResponse.json({ venue: data });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
