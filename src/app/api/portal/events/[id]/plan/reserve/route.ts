import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { planActor } from "@/lib/plan/actor";
import { buildPlanView } from "@/lib/plan/view";
import { dateAvailability, finalizeReservation, latestContract, loadPlan, planCatalog, planSettings, savePlan } from "@/lib/plan/server";
import { buildQuote, money } from "@/lib/plan/quote";
import { packageSnapshot } from "@/lib/data/catalog";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { createDraftFromTemplate, sendContract } from "@/lib/data/contracts";
import { alertStaffOfSubmission } from "@/lib/notify-submission";
import { logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };
const KEY = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Reserve My Date, one step at a time:
 * - check: is the date open?
 * - start: re-checks the date and today's prices (an expired or changed
 *   quote needs the client to accept the new total), saves the package on
 *   the event and issues the agreement. Repeating the same reserveKey
 *   (a double-click or a retry) changes nothing.
 * - request_invoice: asks DCDJs for the QuickBooks deposit invoice (once).
 * - opened_pay_link: the client went to pay in QuickBooks; we show
 *   "payment processing" until the payment is recorded.
 * The booking is confirmed only by finalizeReservation, once the agreement
 * is signed and the deposit is verified on the server.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const who = await planActor(id);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const b = (await req.json().catch(() => ({}))) as { step?: string; reserveKey?: string; acceptTotalCents?: number };
  const db = createAdminClient();
  try {
    const avail = await dateAvailability(db, who.event);
    if (b.step === "check") return NextResponse.json({ availability: avail });

    if (!who.canSignPay) return NextResponse.json({ error: "Reserving the date means signing the agreement and paying the deposit. Only school staff allowed to sign and pay can do that. You can save this quote or schedule a planning call." }, { status: 403 });
    const { plan } = await loadPlan(db, id);
    if (!plan?.package_id) return NextResponse.json({ error: "Choose a package and save your quote first." }, { status: 400 });

    if (b.step === "start") {
      if (!b.reserveKey || !KEY.test(b.reserveKey)) return NextResponse.json({ error: "Reload the page and try again." }, { status: 400 });
      if (plan.reserve_key === b.reserveKey || plan.reserved_at) return NextResponse.json({ repeated: true, view: await buildPlanView(db, who.event, { finalize: true }) });
      if (!avail.available) return NextResponse.json({ error: avail.reason, unavailable: true }, { status: 409 });

      const school = await isSchoolEvent(db, who.event);
      const [catalog, settings] = await Promise.all([planCatalog(db, who.event, school), planSettings(db)]);
      if (!settings.enabled) return NextResponse.json({ error: "Online booking is paused. Schedule a planning call and we'll book it with you." }, { status: 409 });
      const pkg = catalog.packages.find((p) => p.id === plan.package_id);
      if (!pkg) return NextResponse.json({ error: "That package is no longer offered. Pick another and save again.", quoteChanged: true }, { status: 409 });
      const quote = buildQuote({ pkg, addons: catalog.addons, addonIds: plan.addon_ids, policy: settings.policy, eventDepositDollars: who.event.deposit_amount ?? null });
      if (!quote.priceable) return NextResponse.json({ error: `${pkg.name} is priced by quote. Schedule a planning call and DCDJs will send your price.` }, { status: 409 });
      const expired = !!plan.quote_expires_at && Date.parse(plan.quote_expires_at) < Date.now();
      // The total the client saw must still be today's total (it changes if the quote expired and prices moved).
      if (b.acceptTotalCents !== quote.totalCents) {
        return NextResponse.json({ error: expired ? `Your saved quote expired and today's total is ${money(quote.totalCents)}. Review it and reserve again.` : `Your total is now ${money(quote.totalCents)}. Review it and reserve again.`, quoteChanged: true, quote }, { status: 409 });
      }

      const now = new Date().toISOString();
      // Claim the reservation first, so two clicks can't both issue an agreement.
      const { data: claimed } = await db.from("event_plans").update({ reserve_key: b.reserveKey, reserved_at: now, state: "awaiting_agreement", quote: { ...quote, computedAt: now }, quote_expires_at: new Date(Date.now() + settings.quoteValidDays * 86400_000).toISOString(), updated_at: now }).eq("event_id", id).is("reserved_at", null).select("event_id");
      if (!claimed?.length) return NextResponse.json({ repeated: true, view: await buildPlanView(db, who.event, { finalize: true }) });

      const addons = quote.lines.filter((l) => l.kind === "addon").map((l) => ({ id: l.id, name: l.name, price: l.cents / 100 }));
      const snapshot = { ...packageSnapshot({ ...pkg, included_addons: quote.lines.filter((l) => l.kind === "included").map((l) => l.name), quote_before_payment: false }, catalog.name), addons, quote_total: quote.totalCents / 100, request_key: b.reserveKey, requested_at: now, requested_by: who.email, source: "plan_your_event" };
      await db
        .from("events")
        .update({
          package_id: pkg.id,
          package_snapshot: snapshot,
          quoted_amount: quote.totalCents / 100,
          ...(who.event.deposit_amount ? {} : { deposit_amount: quote.depositCents / 100 }),
          entitlements: { live_requests: !!pkg.entitlements.live_requests, lighting: !!pkg.entitlements.lighting, separate_sound: !!pkg.entitlements.separate_sound, dj_towers: !!pkg.entitlements.dj_towers }
        })
        .eq("id", id);

      // The agreement: reuse one already issued, else issue it from the configured template.
      let agreement = "existing";
      const existing = await latestContract(db, id);
      if (!existing || existing.status === "draft") {
        if (settings.agreementTemplateId) {
          // Always fill the agreement now, so it carries this package, these add-ons and this price (invoice).
          const draft = await createDraftFromTemplate(id, existing?.status === "draft" && existing.template_id ? existing.template_id : settings.agreementTemplateId, req.nextUrl.origin);
          await sendContract(draft.id, true);
          agreement = "issued";
        } else agreement = "office";
      }
      const addonText = addons.length ? ` + ${addons.map((a) => a.name).join(", ")}` : "";
      await logActivity({ actorUserId: who.userId, actorLabel: who.email, action: "plan.reserve_started", entityType: "event", entityId: id, eventId: id, metadata: { packageId: pkg.id, totalCents: quote.totalCents, depositCents: quote.depositCents, agreement } });
      await alertStaffOfSubmission({
        title: `Online booking started: ${who.event.title ?? "an event"}`,
        body: `${who.clientName} is reserving ${pkg.name}${addonText} (${money(quote.totalCents)}, deposit ${money(quote.depositCents)}).${agreement === "office" ? " No agreement template is set for online booking: send the agreement from the project." : " The agreement was issued for signature."} The invoice is on the project; the client can pay the deposit by card from their portal.`,
        eventId: id,
        origin: req.nextUrl.origin
      });
      return NextResponse.json({ view: await buildPlanView(db, who.event, { finalize: true }) });
    }

    if (b.step === "request_invoice") {
      if (!plan.reserved_at) return NextResponse.json({ error: "Reserve your date first." }, { status: 400 });
      if (!plan.deposit_requested_at) {
        // Only the first request alerts the office.
        const { data: won } = await db.from("event_plans").update({ deposit_requested_at: new Date().toISOString() }).eq("event_id", id).is("deposit_requested_at", null).select("event_id");
        if (won?.length) {
          await alertStaffOfSubmission({
            title: `Deposit invoice needed: ${who.event.title ?? "an event"}`,
            body: `${who.clientName} signed and is ready to pay the ${money(plan.quote?.depositCents ?? 0)} deposit. Create the QuickBooks invoice and link it on the project as the retainer, with its pay link.`,
            eventId: id,
            origin: req.nextUrl.origin
          });
        }
      }
      return NextResponse.json({ view: await buildPlanView(db, who.event, { finalize: true }) });
    }

    if (b.step === "opened_pay_link") {
      await savePlan(db, id, { pay_link_opened_at: new Date().toISOString() }, who.userId);
      await finalizeReservation(db, id);
      return NextResponse.json({ view: await buildPlanView(db, who.event, { finalize: true }) });
    }

    return NextResponse.json({ error: "Unknown step" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
