import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { listPaymentsForClient } from "@/lib/data/payments";
import { errorMessage } from "@/lib/error-message";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Staff only: this used to answer any signed-in login.
  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  try {
    const payments = await listPaymentsForClient(id);
    return NextResponse.json({ payments });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
