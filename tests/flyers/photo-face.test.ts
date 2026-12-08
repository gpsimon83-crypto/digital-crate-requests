import { describe, expect, it } from "vitest";
import { faceOf, facePoint, facePosition, heroPhotoPosition, heroSettingsForFace, stripFace, withFace } from "@/lib/photo-face";

describe("centering DJ photos on the face", () => {
  const face = { x: 40, y: 25, aspect: 0.75 }; // portrait photo, face high and a little left
  it("keeps the face on the photo URL without changing the image address", () => {
    const url = withFace("https://x.supabase.co/storage/v1/object/public/dj-photos/a.jpg", face);
    expect(url).toBe("https://x.supabase.co/storage/v1/object/public/dj-photos/a.jpg#face=40,25,0.750");
    expect(faceOf(url)).toEqual(face);
    expect(stripFace(url)).toBe("https://x.supabase.co/storage/v1/object/public/dj-photos/a.jpg");
  });
  it("puts the face in the middle of a round avatar", () => {
    // Square box over a 3:4 photo: the photo is 1.333 box-heights tall; the face at 45% should land at the box's middle.
    const mid = { x: 40, y: 45, aspect: 0.75 };
    const p = facePoint(mid, 1);
    expect(p.x).toBe(50);
    const shown = (0.45 * (4 / 3) - (p.y / 100) * (4 / 3 - 1)) * 100; // where the face lands, % of box height
    expect(shown).toBeCloseTo(50, 0);
  });
  it("stops at the photo's edge rather than showing past it", () => {
    expect(facePoint({ x: 50, y: 3, aspect: 0.75 }, 1).y).toBe(0);
    expect(facePoint({ x: 99, y: 50, aspect: 2 }, 1).x).toBe(100);
  });
  it("uses the upper third when the face isn't known", () => {
    expect(facePosition("https://x/a.jpg")).toBe("50% 25%");
  });
  it("moves the banner and card framings onto the face, and yields to a hand-made change", () => {
    const hero = heroSettingsForFace({ zoom: 120, overlayDarkness: 40, card: { zoom: 110 } }, face);
    expect(hero).toMatchObject({ zoom: 120, face, card: { zoom: 110 } });
    expect(heroPhotoPosition(hero, 1)).toEqual(facePoint(face, 1));
    expect(heroPhotoPosition({ ...hero, yPosition: 80 }, 1)).toBeNull();
  });
});
