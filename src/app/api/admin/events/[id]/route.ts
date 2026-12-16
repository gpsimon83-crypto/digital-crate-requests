import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { getEvent, updateEvent, deriveEventStatus } from "@/lib/data/events";
import { listEventPayments, computeBalance } from "@/lib/data/payments";
import { requireAdmin } from "@/lib/require-admin";
import { requireEventAccess } from "@/lib/require-event-access";
import { requireWorkOrStaff } from "@/lib/require-work";
import { stripMoney } from "@/lib/strip-money";
import { PIPELINE_STAGES } from "@/lib/pipeline-stage";
import { diffTrackedFields, recordChangeOrderIfSigned, listChangeOrdersForEvent } from "@/lib/data/contract-change-orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { venueKinds } from "@/lib/venue/school-server";
import { listIssuedQuotes } from "@/lib/data/contracts";
import { listEventInvoices, withQuickBooksPaid } from "@/lib/data/invoices";
import { conversationState } from "@/lib/conversation-state";
import { confirmBooking, supabaseConfirmDeps } from "@/lib/security/booking-confirmation";

const VALID_STATUSES = ["inquiry", "pending_confirmation", "confirmed", "live", "ended", "declined"];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Staff see every project; a DJ only sees projects assigned to them —
  // this route previously only checked "is signed in", which let any DJ
  // fetch any other DJ's project by guessing/knowing its id.
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  // Work access (lib/work-access): every project, but no money unless it's their own gig.
  const noMoney = access.work && access.event.dj_id !== access.dj?.id;

  try {
    const event = await getEvent(id);

    let payments: Awaited<ReturnType<typeof listEventPayments>> = [];
    let balance = computeBalance(event, []);
    try {
      payments = await listEventPayments(id);
      balance = withQuickBooksPaid(computeBalance(event, payments), await listEventInvoices(createAdminClient(), id));
    } catch {
      // leave payments/balance at their zeroed defaults
    }

    const changeOrders = await listChangeOrdersForEvent(id).catch(() => []);
    const received = await receivedInquiry(id);
    const venueMedia = await venueMediaFor(event.venue_id as string | null);

    if (noMoney) return NextResponse.json({ event: stripMoney(event), payments: [], balance: null, changeOrders: [], money: false, received: stripMoney(received), venueMedia, conversation: await conversationState(createAdminClient(), id) });
    const db2 = createAdminClient();
    const invoices = await listEventInvoices(db2, id);
    let invoicesReady = false;
    try {
      invoicesReady = !(await db2.from("event_invoices").select("id").limit(1)).error;
    } catch {
      invoicesReady = false;
    }
    return NextResponse.json({ event, payments, balance, changeOrders, money: true, received, venueMedia, quotes: await listIssuedQuotes(id), invoices, invoicesReady, conversation: await conversationState(db2, id) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireWorkOrStaff();
  if (actor instanceof NextResponse) return actor;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (!actor.staff && (body as { finalAmount?: unknown }).finalAmount !== undefined) {
    return NextResponse.json({ error: "Only the office can change the amount." }, { status: 403 });
  }
  const { status, pipelineStage, internalNotes, clientId, sendWeddingMusicPlan, startsAt, endsAt, venueId, finalAmount, djId } = body as {
    status?: string;
    pipelineStage?: string;
    internalNotes?: string;
    clientId?: string | null;
    sendWeddingMusicPlan?: boolean;
    startsAt?: string;
    endsAt?: string;
    venueId?: string | null;
    finalAmount?: number | null;
    djId?: string | null;
    title?: string;
    eventType?: string | null;
    expectedGuests?: number | null;
  };

  if (status && !VALID_STATUSES.includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  if (pipelineStage && !(PIPELINE_STAGES as readonly string[]).includes(pipelineStage)) {
    return NextResponse.json({ error: "Invalid pipeline stage" }, { status: 400 });
  }

  try {
    const updates: Record<string, unknown> = {};
    if (status === "confirmed") {
      // Same server-side confirmation rules as the Confirm button (approval,
      // optional contract/deposit requirements, no DJ double-booking).
      const r = await confirmBooking({ eventId: id, isStaff: true, allowOverlap: (body as { allowOverlap?: unknown }).allowOverlap === true }, supabaseConfirmDeps());
      if (r.status !== 200) return NextResponse.json(r.body, { status: r.status });
    } else if (status) {
      updates.status = status;
      updates.event_status = deriveEventStatus(status);
    }
    if (pipelineStage) updates.pipeline_stage = pipelineStage;
    if (internalNotes !== undefined) updates.internal_notes = internalNotes;
    if (clientId !== undefined) updates.client_id = clientId || null;
    if (sendWeddingMusicPlan) updates.wedding_music_plan_sent_at = new Date().toISOString();
    if (startsAt !== undefined) updates.starts_at = startsAt;
    if (endsAt !== undefined) updates.ends_at = endsAt;
    if (venueId !== undefined) updates.venue_id = venueId || null;
    if (finalAmount !== undefined) {
      // The agreement that's out for signature fixed the price on its invoice.
      const { priceLockedBySentAgreement } = await import("@/lib/invoices/server");
      const locked = await priceLockedBySentAgreement(createAdminClient(), id);
      const before = locked ? Math.round(Number(finalAmount ?? 0) * 100) : null;
      if (locked && before !== locked.totalCents) {
        return NextResponse.json({ error: `The agreement out for signature locked the price at $${(locked.totalCents / 100).toFixed(2)} (invoice ${locked.number}). Void that agreement in Contracts, change the price, then send a new one.` }, { status: 409 });
      }
      updates.final_amount = finalAmount;
    }
    if (djId !== undefined) updates.dj_id = djId || null;
    // Project name, type and guest count (renaming a project).
    const b = body as { title?: unknown; eventType?: unknown; expectedGuests?: unknown };
    if (b.title !== undefined) {
      const t = typeof b.title === "string" ? b.title.trim() : "";
      if (!t || t.length > 200) return NextResponse.json({ error: "A project needs a name (up to 200 characters)" }, { status: 400 });
      updates.title = t;
    }
    if (b.eventType !== undefined) updates.event_type = typeof b.eventType === "string" && b.eventType.trim() ? b.eventType.trim().slice(0, 100) : null;
    if (b.expectedGuests !== undefined) {
      const n = b.expectedGuests === null || b.expectedGuests === "" ? null : Number(b.expectedGuests);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 100000)) return NextResponse.json({ error: "Guest count must be a whole number" }, { status: 400 });
      updates.expected_guests = n;
    }

    // These specific fields are what a signed contract's terms cover —
    // changing any of them while a contract is already signed needs both
    // parties to acknowledge it, not just silently take effect.
    const tracksChangeOrder = startsAt !== undefined || endsAt !== undefined || venueId !== undefined || finalAmount !== undefined;
    const before = tracksChangeOrder ? await getEvent(id) : null;

    const event = Object.keys(updates).length > 0 ? await updateEvent(id, updates) : await getEvent(id);

    if (before) {
      const changes = diffTrackedFields(
        { ...before, venue_name: before.venues?.name },
        { ...event, venue_name: event.venues?.name }
      );
      await recordChangeOrderIfSigned(id, changes);
    }

    return NextResponse.json({ event: actor.staff ? event : stripMoney(event) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  try {
    // Every payment/contract/file/message/task/questionnaire row cascades
    // away with the event (on delete cascade in the schema) — that's fine
    // for planning artifacts, but a project with real payment history
    // shouldn't be one click + a confirm away from losing that record.
    const payments = await listEventPayments(id);
    if (payments.length > 0) {
      return NextResponse.json(
        { error: "This project has payment history and can't be deleted. Remove its payments first if you're sure." },
        { status: 409 }
      );
    }

    const db = createAdminClient();
    const { error } = await db.from("events").delete().eq("id", id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/**
 * Everything the client typed into the website form that created this
 * project, exactly as received (never the spam-check signals). Null for
 * projects that didn't come from the form.
 */
async function receivedInquiry(eventId: string) {
  const base = "kind, source, created_at, verified_at, name, email, phone, event_date, event_type, venue_name, expected_guests, budget_range, message, slot_start, preferred_dj:djs(display_name)";
  const db = createAdminClient();
  const read = (cols: string) => db.from("inquiry_submissions").select(cols).eq("event_id", eventId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  try {
    let res = await read(`${base}, package:packages(name)`);
    if (res.error) res = await read(base); // before the Services migration
    return res.error ? null : (res.data ?? null);
  } catch {
    return null;
  }
}

/** The linked venue's own photo and whether it's a school (for the Venue card). Never fails the page. */
async function venueMediaFor(venueId: string | null): Promise<{ coverUrl: string | null; isSchool: boolean } | null> {
  if (!venueId) return null;
  try {
    const db = createAdminClient();
    const { data } = await db.from("venues").select("cover_url").eq("id", venueId).maybeSingle();
    const kind = (await venueKinds(db, [venueId])).kinds.get(venueId);
    return { coverUrl: (data?.cover_url as string | null) ?? null, isSchool: kind?.venue_type === "school" };
  } catch {
    return null;
  }
}
