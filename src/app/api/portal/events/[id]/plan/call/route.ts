import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { planActor } from "@/lib/plan/actor";
import { buildPlanView } from "@/lib/plan/view";
import { loadPlan, savePlan } from "@/lib/plan/server";
import { money } from "@/lib/plan/quote";
import { slotAvailable } from "@/lib/scheduler-slots";
import { createMeeting } from "@/lib/data/event-meetings";
import { alertStaffOfSubmission } from "@/lib/notify-submission";
import { logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Schedule a Planning Call from the quote summary (before paying). Uses the
 * office's scheduler hours and blocks; the call is saved as a project
 * meeting with the saved quote, add-ons and the client's questions in its
 * notes for DCDJs to review. A call doesn't reserve the date.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const who = await planActor(id);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const b = (await req.json().catch(() => ({}))) as { date?: string; time?: string; questions?: string };
  if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !b.time || !/^\d{2}:\d{2}$/.test(b.time)) return NextResponse.json({ error: "Pick a day and time." }, { status: 400 });
  const questions = (b.questions ?? "").trim().slice(0, 2000);
  try {
    const db = createAdminClient();
    const { plan, ready } = await loadPlan(db, id);
    if (!ready) return NextResponse.json({ error: "Plan Your Event needs migration 0084. Ask Digital Crate DJs to finish setting it up." }, { status: 503 });
    if (!plan?.quote) return NextResponse.json({ error: "Save your quote first, so DCDJs can review it before the call." }, { status: 400 });

    // One upcoming planning call at a time: a repeat (double-click) returns it.
    if (plan.call_meeting_id) {
      const { data: m } = await db.from("event_meetings").select("id, status, ends_at").eq("id", plan.call_meeting_id).maybeSingle();
      const cur = m as { status: string; ends_at: string } | null;
      if (cur && cur.status === "scheduled" && Date.parse(cur.ends_at) > Date.now()) return NextResponse.json({ repeated: true, view: await buildPlanView(db, who.event) });
    }

    const slot = await slotAvailable(b.date, b.time);
    if (!slot.ok) return NextResponse.json({ error: slot.error }, { status: slot.status });

    const q = plan.quote;
    const lines = q.lines.map((l) => `• ${l.name}: ${l.kind === "included" ? "included" : money(l.cents)}`).join("\n");
    const notes = [
      `Planning call booked from Plan Your Event by ${who.clientName}${who.email ? ` (${who.email})` : ""}.`,
      `This call does not reserve the date.`,
      ``,
      `Saved quote (${q.packageName}):`,
      lines,
      `Total ${money(q.totalCents)} · deposit ${money(q.depositCents)} · balance ${money(q.balanceCents)}${plan.quote_expires_at ? ` · quote valid until ${plan.quote_expires_at.slice(0, 10)}` : ""}`,
      ``,
      `Questions from the client:`,
      questions || plan.answers?.questions || "(none)",
      ``,
      `Client's quote: /portal/events/${id}/plan`
    ].join("\n");

    const meeting = await createMeeting(id, { startsAt: slot.start.toISOString(), endsAt: slot.end.toISOString(), location: "Phone or video call", notes, createdBy: who.userId });
    await savePlan(db, id, { call_meeting_id: meeting.id, answers: { ...plan.answers, questions: questions || plan.answers?.questions } }, who.userId);
    await logActivity({ actorUserId: who.userId, actorLabel: who.email, action: "plan.call_booked", entityType: "event", entityId: id, eventId: id, metadata: { meetingId: meeting.id, startsAt: meeting.starts_at, totalCents: q.totalCents } });
    await alertStaffOfSubmission({
      title: `Planning call booked: ${who.event.title ?? "an event"}`,
      body: `${who.clientName} booked a planning call for ${b.date} at ${b.time} about ${q.packageName} (${money(q.totalCents)}). Their quote and questions are in the meeting notes. The date isn't reserved yet.`,
      eventId: id,
      origin: req.nextUrl.origin
    });
    return NextResponse.json({ view: await buildPlanView(db, who.event) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
