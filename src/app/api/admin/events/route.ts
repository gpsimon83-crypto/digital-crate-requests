import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { listEvents, createEvent } from "@/lib/data/events";
import { requireAuth } from "@/lib/require-auth";
import { requireWorkOrStaff } from "@/lib/require-work";
import { hasWorkAccess } from "@/lib/work-access";
import { stripMoney } from "@/lib/strip-money";
import { staffSessionMeetsMfa } from "@/lib/security/mfa";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { djRowForUser, viewAsDjIdFor } from "@/lib/view-as";
import { isStaffRole, accountRole } from "@/lib/roles";

/**
 * Staff see every event, same as always. A DJ used to get the exact same
 * unfiltered response (client PII, financials, every other DJ's bookings)
 * and relied on the browser to filter it down — this scopes it server-side
 * instead, matching the ownership check already used on the single-event
 * route (requireEventAccess).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;

  try {
    const events = await listEvents();

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const viewing = user ? await viewAsDjIdFor(createAdminClient(), user.id) : null;
    // Work access (lib/work-access): the admin Projects list asks for ?scope=work and
    // gets every project without money. Their DJ pages keep getting only their own gigs.
    if (user && !viewing && !isStaffRole(accountRole(user)) && hasWorkAccess(user) && req.nextUrl.searchParams.get("scope") === "work") {
      if (!(await staffSessionMeetsMfa(supabase))) return NextResponse.json({ error: "Two-factor verification required", mfa: true }, { status: 403 });
      return NextResponse.json({ events: stripMoney(events), money: false });
    }
    if (user && (viewing || !isStaffRole(accountRole(user)))) {
      const db = createAdminClient();
      const dj = await djRowForUser(db, user.id);
      const scoped = dj ? events.filter((e) => e.dj_id === dj.id) : [];
      return NextResponse.json({ events: scoped });
    }

    return NextResponse.json({ events });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const actor = await requireWorkOrStaff();
  if (actor instanceof NextResponse) return actor;

  const body = await req.json();
  const { title, djId, venueId, clientId, startsAt, endsAt, eventType, serviceType, expectedGuests, quotedAmount } = body;

  if (!title || !startsAt) {
    return NextResponse.json({ error: "title and startsAt are required" }, { status: 400 });
  }
  if (!clientId) {
    return NextResponse.json({ error: "clientId is required — every project needs a linked contact" }, { status: 400 });
  }

  try {
    const event = await createEvent({
      title,
      djId,
      venueId,
      clientId,
      startsAt,
      endsAt,
      eventType,
      serviceType,
      expectedGuests,
      // Work access sets no price; the office adds it.
      quotedAmount: actor.staff ? quotedAmount : undefined,
    });
    return NextResponse.json({ event: actor.staff ? event : stripMoney(event) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
