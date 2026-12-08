import type { SupabaseClient } from "@supabase/supabase-js";
import { heroSettingsForFace, stripFace, validFace, withFace, type Face } from "@/lib/photo-face";

/** The face found in the browser, sent with an upload as JSON in the "face" field. */
export function faceFromForm(value: FormDataEntryValue | null): Face | null {
  if (typeof value !== "string" || !value) return null;
  try {
    return validFace(JSON.parse(value));
  } catch {
    return null;
  }
}

/**
 * Centers a DJ's photo on the face: tags the photo URL with it and moves the
 * banner and card framings onto it. With no face found, a new photo starts
 * from the default framing instead of the last photo's.
 */
export async function photoUpdateWithFace(db: SupabaseClient, djId: string, photoUrl: string, face: Face | null) {
  const { data } = await db.from("djs").select("hero_settings").eq("id", djId).maybeSingle();
  const current = (data?.hero_settings ?? {}) as Record<string, unknown>;
  if (!face) {
    const rest = { ...current };
    delete rest.face;
    delete rest.xPosition;
    delete rest.yPosition;
    if (rest.card && typeof rest.card === "object") rest.card = { ...(rest.card as object), x: undefined, y: undefined };
    return { photo_url: stripFace(photoUrl), hero_settings: rest };
  }
  return { photo_url: withFace(photoUrl, face), hero_settings: heroSettingsForFace(current, face) };
}
