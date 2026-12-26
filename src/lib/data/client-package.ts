import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPlan } from "@/lib/plan/server";
import { summaryFromBuilder, summaryFromPlan, type ClientPackageSummary } from "@/lib/client-package";
import type { PriceBreakdown } from "@/lib/packages/types";

/** The client's chosen package for a project, read the same way for the portal, the office and the DJ. */
export async function getClientPackageSummary(db: SupabaseClient, eventId: string): Promise<ClientPackageSummary | null> {
  const { plan } = await loadPlan(db, eventId);
  const fromPlan = plan ? summaryFromPlan({ state: plan.state, quote: plan.quote, quoteExpiresAt: plan.quote_expires_at, savedAt: plan.updated_at ?? null }) : null;
  if (fromPlan) return fromPlan;

  const { data: sel } = await db
    .from("event_package_selections")
    .select("status, price_snapshot, updated_at, package_template_id")
    .eq("event_id", eventId)
    .eq("is_current", true)
    .maybeSingle();
  if (!sel) return null;
  const row = sel as { status: string; price_snapshot: PriceBreakdown | null; updated_at: string | null; package_template_id: string | null };
  let name: string | null = null;
  if (row.package_template_id) {
    const { data: t } = await db.from("package_templates").select("name").eq("id", row.package_template_id).maybeSingle();
    name = (t as { name?: string } | null)?.name ?? null;
  }
  return summaryFromBuilder(row, name);
}
