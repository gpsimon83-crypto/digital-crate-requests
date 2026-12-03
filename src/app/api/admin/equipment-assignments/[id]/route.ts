import { NextRequest, NextResponse } from "next/server";
import { requireWork } from "@/lib/require-work";
import { removeAssignment } from "@/lib/data/equipment-assignments";
import { errorMessage } from "@/lib/error-message";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireWork();
  if (denied) return denied;

  const { id } = await params;
  try {
    await removeAssignment(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
