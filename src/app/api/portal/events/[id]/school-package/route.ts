import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import { packageSnapshot } from "@/lib/data/catalog";
import { schoolPackages } from "@/lib/school/server";
import { BOOKED } from "@/lib/school/events";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { alertStaffOfSubmission } from "@/lib/notify-submission";
import { logActivity } from "@/lib/activity";
import { errorMessage } from "@/lib/error-message";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * School event → Booking & Billing → "Request this package". Saves the
 * package on the event itself (events.package_id + a frozen package_snapshot,
 * the same record website inquiries use) and starts DCDJs' review: an
 * in-app and email alert to the office, and an activity entry. Booking is
 * confirmed later by the office, as for every event.
 *
 * One request per submission: the page sends a requestKey; a repeat with the
 * same key (a double-click or a retry) returns the saved request and sends no
 * second alert.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { packageId?: unknown; requestKey?: unknown };
  const packageId = typeof body.packageId === "string" && UUID.test(body.packageId) ? body.packageId : null;
  const requestKey = typeof body.requestKey === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.requestKey) ? body.requestKey : null;
  if (!packageId) return NextResponse.json({ error: "Pick a package." }, { status: 400 });
  if (!requestKey) return NextResponse.json({ error: "Reload the page and try again." }, { status: 400 });

  try {
    const actor = await getPortalActor(user.id, id);
    if (!actor) return NextResponse.json({ error: "No client record linked to this account" }, { status: 403 });
    const event = await getClientEvent(actor.client.id, id);
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    const db = createAdminClient();
    if (!(await isSchoolEvent(db, event))) return NextResponse.json({ error: "Packages here are for school events." }, { status: 400 });

    const current = (event.package_snapshot ?? null) as { request_key?: string; id?: string } | null;
    if (current?.request_key === requestKey) return NextResponse.json({ ok: true, repeated: true, requested: current });
    if (BOOKED.includes(event.status ?? "")) {
      return NextResponse.json({ error: "This dance is already booked. To change the package, message Digital Crate DJs from Files & Messages." }, { status: 409 });
    }

    const pkg = (await schoolPackages(db)).find((p) => p.id === packageId);
    if (!pkg) return NextResponse.json({ error: "That package isn't offered for school events right now." }, { status: 400 });

    const snapshot = {
      ...packageSnapshot(pkg, "School Events"),
      entitlements: pkg.entitlements,
      request_key: requestKey,
      requested_at: new Date().toISOString(),
      requested_by: user.email ?? null
    };
    // Only if this submission hasn't already been saved (two clicks arriving together).
    const { data: won, error } = await db
      .from("events")
      .update({ package_id: pkg.id, package_snapshot: snapshot })
      .eq("id", id)
      .or(`package_snapshot.is.null,package_snapshot->>request_key.is.null,package_snapshot->>request_key.neq.${requestKey}`)
      .select("id");
    if (error) throw error;
    if (!won?.length) return NextResponse.json({ ok: true, repeated: true, requested: snapshot });
    // What the package unlocks belongs to the event from now on (survives package renames).
    await db.from("events").update({ entitlements: pkg.entitlements }).eq("id", id);

    const price = pkg.pricing_type === "quote" || pkg.price == null ? "price on request" : `${pkg.pricing_type === "starting_at" ? "from " : ""}$${Number(pkg.price).toLocaleString("en-US")}`;
    await logActivity({ actorUserId: user.id, actorLabel: user.email ?? null, action: "package.requested", entityType: "event", entityId: id, eventId: id, metadata: { packageId: pkg.id, name: pkg.name, changedFrom: current?.id ?? null } });
    await alertStaffOfSubmission({
      title: `Package requested: ${pkg.name}`,
      body: `${event.title ?? "A school dance"} asked for ${pkg.name} (${price}). Confirm availability and send the quote.`,
      eventId: id,
      origin: req.nextUrl.origin
    });
    return NextResponse.json({ ok: true, requested: snapshot });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
