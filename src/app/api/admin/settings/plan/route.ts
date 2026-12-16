import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorMessage } from "@/lib/error-message";
import { planSettings } from "@/lib/plan/server";
import { DEFAULT_BALANCE_RULE, parseBalanceRule } from "@/lib/invoices/build";

/** Online booking (Plan Your Event) settings: deposit policy, quote validity, agreement template, when the balance is due. Staff only. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const db = createAdminClient();
  const s = await planSettings(db);
  const { data: templates } = await db.from("library_items").select("id, title").eq("category", "contract_template").order("title");
  return NextResponse.json({ settings: s, templates: templates ?? [] });
}

export async function PUT(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { enabled?: boolean; depositType?: string; depositValue?: number; quoteValidDays?: number; agreementTemplateId?: string | null; balanceDueRule?: unknown };
  const depositType = b.depositType === "flat" ? "flat" : "percent";
  const depositValue = Number(b.depositValue);
  if (!(depositValue > 0) || (depositType === "percent" && depositValue > 100)) return NextResponse.json({ error: depositType === "percent" ? "Deposit is a percent from 1 to 100." : "Enter the deposit in dollars." }, { status: 400 });
  const quoteValidDays = Math.round(Number(b.quoteValidDays));
  if (!(quoteValidDays >= 1 && quoteValidDays <= 90)) return NextResponse.json({ error: "Quotes stay valid for 1 to 90 days." }, { status: 400 });
  try {
    const db = createAdminClient();
    const agreementTemplateId = typeof b.agreementTemplateId === "string" && b.agreementTemplateId ? b.agreementTemplateId : null;
    if (agreementTemplateId) {
      const { data: t } = await db.from("library_items").select("id").eq("id", agreementTemplateId).eq("category", "contract_template").maybeSingle();
      if (!t) return NextResponse.json({ error: "Pick a contract template from the Library." }, { status: 400 });
    }
    const balanceDueRule = b.balanceDueRule === undefined ? (await planSettings(db)).balanceDueRule : parseBalanceRule(b.balanceDueRule);
    if (!balanceDueRule) return NextResponse.json({ error: "Pick when the balance is due." }, { status: 400 });
    const plan_settings = { enabled: b.enabled !== false, depositType, depositValue, quoteValidDays, agreementTemplateId, balanceDueRule: balanceDueRule ?? DEFAULT_BALANCE_RULE };
    const { error } = await db.from("platform_settings").update({ plan_settings }).eq("id", true);
    if (error) return NextResponse.json({ error: /plan_settings/.test(error.message) ? "Run migration 0084 in Supabase first." : error.message }, { status: 503 });
    return NextResponse.json({ settings: await planSettings(db) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
