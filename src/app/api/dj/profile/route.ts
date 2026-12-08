import { faceFromForm, photoUpdateWithFace } from "@/lib/data/dj-photo-face";
import { NextRequest, NextResponse } from "next/server";
import { mergeSavedFraming } from "@/lib/hero-settings";
import { errorMessage } from "@/lib/error-message";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOwnDjId } from "@/lib/dj-auth";

export async function GET() {
  const djId = await getOwnDjId();
  if (!djId) return NextResponse.json({ error: "Not signed in as a DJ" }, { status: 401 });

  try {
    const db = createAdminClient();
    const { data, error } = await db.from("djs").select("*").eq("id", djId).single();
    if (error) throw error;
    return NextResponse.json({ dj: data });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest) {
  const djId = await getOwnDjId();
  if (!djId) return NextResponse.json({ error: "Not signed in as a DJ" }, { status: 401 });

  try {
    const db = createAdminClient();
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const photo = form.get("photo");
      const update: Record<string, unknown> = {};

      if (photo instanceof File && photo.size > 0) {
        const ext = photo.name.split(".").pop() || "jpg";
        const path = `${djId}-${Date.now()}.${ext}`;
        const buffer = Buffer.from(await photo.arrayBuffer());
        const { error: uploadError } = await db.storage
          .from("dj-photos")
          .upload(path, buffer, { contentType: photo.type, upsert: true });
        if (uploadError) throw uploadError;

        const { data: publicUrl } = db.storage.from("dj-photos").getPublicUrl(path);
        Object.assign(update, await photoUpdateWithFace(db, djId, publicUrl.publicUrl, faceFromForm(form.get("face"))));
      }

      if (Object.keys(update).length === 0) {
        return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
      }

      const { data, error } = await db.from("djs").update(update).eq("id", djId).select().single();
      if (error) throw error;
      return NextResponse.json({ dj: data });
    }

    const body = await req.json();
    const update: Record<string, unknown> = {};
    if (body.heroSettings && typeof body.heroSettings === "object") {
      const { data: cur } = await db.from("djs").select("hero_settings").eq("id", djId).maybeSingle();
      update.hero_settings = mergeSavedFraming(cur?.hero_settings, body.heroSettings);
    }
    if (typeof body.signaturePhone === "string") update.signature_phone = body.signaturePhone.trim() || null;
    if (typeof body.signatureEmail === "string") update.signature_email = body.signatureEmail.trim() || null;

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const { data, error } = await db.from("djs").update(update).eq("id", djId).select().single();
    if (error) throw error;
    return NextResponse.json({ dj: data });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 503 });
  }
}
