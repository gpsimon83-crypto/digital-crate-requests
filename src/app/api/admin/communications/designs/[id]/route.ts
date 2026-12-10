import { NextRequest, NextResponse } from "next/server";
import { errorMessage } from "@/lib/error-message";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaffUser } from "@/lib/comm/server";
import { sanitizeDesign } from "@/lib/comm/blocks";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffUser();
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  try {
    const db = createAdminClient();
    const { data, error } = await db.from("comm_email_designs").select("*").eq("id", id).is("archived_at", null).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Design not found" }, { status: 404 });
    return NextResponse.json({ design: { ...data, ...sanitizeDesign(data) } });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffUser();
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid design" }, { status: 400 });
  // Just the "DJs can use" switch.
  if (typeof body.dj_can_use === "boolean" && !("blocks" in body)) {
    try {
      const db = createAdminClient();
      const { data, error } = await db.from("comm_email_designs").update({ dj_can_use: body.dj_can_use, updated_by: auth.userId }).eq("id", id).is("archived_at", null).select("id, dj_can_use").maybeSingle();
      if (error) {
        if (/dj_can_use/.test(error.message)) return NextResponse.json({ error: "Run migration 0077 in Supabase first, then try again." }, { status: 503 });
        throw error;
      }
      if (!data) return NextResponse.json({ error: "Design not found" }, { status: 404 });
      return NextResponse.json({ design: data });
    } catch (err) {
      return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
    }
  }
  const design = sanitizeDesign(body);
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from("comm_email_designs")
      .update({ ...design, updated_by: auth.userId, updated_at: new Date().toISOString() })
      .eq("id", id)
      .is("archived_at", null)
      .select("id, updated_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Design not found" }, { status: 404 });
    return NextResponse.json({ design: data });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

/** Archives (soft-deletes) so past sends keep their history. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffUser();
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  try {
    const db = createAdminClient();
    const { error } = await db.from("comm_email_designs").update({ archived_at: new Date().toISOString(), updated_by: auth.userId }).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
