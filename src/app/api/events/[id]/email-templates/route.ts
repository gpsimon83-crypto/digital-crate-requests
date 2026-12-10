import { NextRequest, NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/require-event-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { composeTemplatesFor } from "@/lib/compose-templates";

/** Email templates for this project's compose box: everything for admins, only allowed ones for the project's DJ. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireEventAccess(id, { allowWork: true });
  if (!access.authorized) return NextResponse.json({ error: access.error }, { status: access.status });
  try {
    const templates = await composeTemplatesFor(createAdminClient(), access.isAdmin);
    return NextResponse.json({ templates, isAdmin: access.isAdmin });
  } catch {
    return NextResponse.json({ templates: [], isAdmin: access.isAdmin });
  }
}
