import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePortalReadAccess } from "@/lib/require-portal-access";
import { errorMessage } from "@/lib/error-message";
import { buildPlanView, type PlanEvent } from "@/lib/plan/view";
import { planActor } from "@/lib/plan/actor";
import { loadPlan, planCatalog, planSettings, savePlan } from "@/lib/plan/server";
import { isSchoolEvent } from "@/lib/venue/school-server";
import { buildQuote, NEED_QUESTIONS, type Answers } from "@/lib/plan/quote";
import { PORTAL_THEMES, resolvePortalTheme } from "@/lib/portal-themes";

type Ctx = { params: Promise<{ id: string }> };

/** Plan Your Event: the event, packages, saved choices, quote and where the booking stands. Clients, school staff and staff previews (read-only). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const access = await requirePortalReadAccess(id);
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const db = createAdminClient();
    const { ready } = await loadPlan(db, id);
    const view = await buildPlanView(db, access.event as PlanEvent, { finalize: true });
    // The same color theme as the event page (event type, or the theme the office picked for this event).
    const { data: ps } = await db.from("platform_settings").select("portal_theme_by_category").eq("id", true).maybeSingle();
    const ev = access.event as { event_category?: string | null; portal_hero_settings?: { portalTheme?: string | null } | null };
    const theme = resolvePortalTheme(ev.event_category as never, ev.portal_hero_settings?.portalTheme ?? null, ((ps as { portal_theme_by_category?: Record<string, string> } | null)?.portal_theme_by_category ?? {}) as never);
    return NextResponse.json({ ...view, theme, themeDark: PORTAL_THEMES.find((t) => t.id === theme)?.dark ?? false, ready, permissions: { staffPreview: access.isStaffPreview, canSignPay: access.isStaffPreview ? access.canSignPay : access.canSignPay, canEdit: !access.isStaffPreview || !!access.actingAs } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Save the client's answers, package and add-ons, and the quote at today's prices (valid for the configured number of days). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const who = await planActor(id);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const b = (await req.json().catch(() => ({}))) as { answers?: Answers; packageId?: string | null; addonIds?: unknown };
  try {
    const db = createAdminClient();
    const { plan, ready } = await loadPlan(db, id);
    if (!ready) return NextResponse.json({ error: "Plan Your Event needs migration 0084. Ask Digital Crate DJs to finish setting it up." }, { status: 503 });
    if (plan?.reserved_at) return NextResponse.json({ error: "Your booking is already in progress, so the package can't change here. Message Digital Crate DJs to change it." }, { status: 409 });
    const school = await isSchoolEvent(db, who.event);
    const [catalog, settings] = await Promise.all([planCatalog(db, who.event, school), planSettings(db)]);
    const pkg = b.packageId ? catalog.packages.find((p) => p.id === b.packageId) : null;
    if (b.packageId && !pkg) return NextResponse.json({ error: "That package isn't offered for this event right now." }, { status: 400 });
    const addonIds = Array.isArray(b.addonIds) ? [...new Set(b.addonIds.filter((x): x is string => typeof x === "string" && catalog.addons.some((a) => a.id === x)))] : [];
    const answers: Answers = {};
    for (const q of NEED_QUESTIONS) {
      const v = b.answers?.[q.key];
      answers[q.key] = v === true ? true : v === false ? false : null;
    }
    if (typeof b.answers?.questions === "string") answers.questions = b.answers.questions.slice(0, 2000);
    const quote = pkg ? buildQuote({ pkg, addons: catalog.addons, addonIds, policy: settings.policy, eventDepositDollars: who.event.deposit_amount ?? null }) : null;
    const now = new Date();
    await savePlan(
      db,
      id,
      {
        answers,
        package_id: pkg?.id ?? null,
        addon_ids: quote ? addonIds.filter((a) => !quote.droppedAddonIds.includes(a)) : addonIds,
        quote: quote ? { ...quote, computedAt: now.toISOString() } : null,
        quote_expires_at: quote ? new Date(now.getTime() + settings.quoteValidDays * 86400_000).toISOString() : null,
        state: "saved"
      },
      who.userId
    );
    return NextResponse.json(await buildPlanView(db, who.event));
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
