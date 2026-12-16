import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePortalReadAccess } from "@/lib/require-portal-access";
import { errorMessage } from "@/lib/error-message";
import { invoiceView } from "@/lib/invoices/server";
import { invoiceHeader } from "@/lib/invoices/header";

/** The client's invoice: lines, totals, what's paid, deposit and balance due. Clients, school staff and staff previews. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requirePortalReadAccess(id);
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const db = createAdminClient();
    const v = await invoiceView(db, id);
    // Who set the due date is office detail; the rest is the client's own bill.
    const invoice = v.invoice ? { ...v.invoice, balance_rule_set_by: null, contract_id: null } : null;
    return NextResponse.json({ ...v, invoice, header: await invoiceHeader(db, id) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
