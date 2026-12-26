import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePortalReadAccess } from "@/lib/require-portal-access";
import { getClientPackageSummary } from "@/lib/data/client-package";
import { errorMessage } from "@/lib/error-message";

/** The package and price the client chose, for their event page. Same reading the office and the DJ see. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requirePortalReadAccess(id);
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    return NextResponse.json({ summary: await getClientPackageSummary(createAdminClient(), id) });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
