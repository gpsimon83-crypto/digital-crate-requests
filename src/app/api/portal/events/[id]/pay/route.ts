import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { createClient } from "@/lib/supabase/server";
import { getPortalActor, getClientEvent } from "@/lib/data/portal";
import { listEventPayments, computeBalance } from "@/lib/data/payments";
import { getStripe } from "@/lib/stripe";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { kind, amountCents } = body as { kind?: string; amountCents?: number };

  if (!kind || !["deposit", "balance", "other"].includes(kind) || typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents < 50) {
    return NextResponse.json({ error: "Choose a payment type and an amount of at least $0.50." }, { status: 400 });
  }

  try {
    const actor = await getPortalActor(user.id, id);
    if (!actor) {
      const { accountRole, isStaffRole } = await import("@/lib/roles");
      if (isStaffRole(accountRole(user))) {
        return NextResponse.json({ error: `You're signed in as staff (${user.email}), so you can't pay as the client. To test a payment, open the portal in a private window and sign in with the client's email.` }, { status: 403 });
      }
      return NextResponse.json({ error: `This login (${user.email}) isn't linked to the client on this event. Sign in with the email the office has for the client, or ask the office to update the client's email.` }, { status: 403 });
    }
    // School staff: only those the office marked "Can sign & pay".
    if (!actor.canSignPay) return NextResponse.json({ error: "Only school staff allowed to sign and pay can make payments. Ask Digital Crate DJs to give you access, or ask your business office." }, { status: 403 });
    const client = actor.client;
    // Test projects never take a real card payment.
    const { isTestEvent } = await import("@/lib/test-projects");
    const { createAdminClient } = await import("@/lib/supabase/admin");
    if (await isTestEvent(createAdminClient(), id)) {
      return NextResponse.json({ error: "Test project: card payments are turned off. Staff record test payments by linking a QuickBooks test invoice on the project." }, { status: 400 });
    }

    const event = await getClientEvent(client.id, id);
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const payments = await listEventPayments(id);
    const { balanceCents } = computeBalance(event, payments);

    if (amountCents > balanceCents) {
      return NextResponse.json({ error: `That's more than the remaining balance ($${(balanceCents / 100).toFixed(2)})` }, { status: 400 });
    }

    const intent = await getStripe().paymentIntents.create({
      amount: amountCents,
      currency: "usd",
      capture_method: "automatic",
      metadata: {
        type: "event_payment",
        eventId: id,
        kind
      }
    });

    return NextResponse.json({ clientSecret: intent.client_secret });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
