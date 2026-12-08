/**
 * Where the face is in a DJ's photo, so every crop of it (round avatars,
 * cards, banners) is centered on the face rather than the middle of the
 * picture.
 *
 * Found in the browser when a photo is uploaded (lib/detect-face). Kept in
 * two places: on the photo's own URL as "#face=x,y,aspect" (a URL fragment is
 * never sent to the server, so the image loads exactly as before, and every
 * place that has the URL has the position), and in hero_settings.face, from
 * which the banner and card framings are set.
 */
export interface Face {
  /** Face center, percent of the image width and height. */
  x: number;
  y: number;
  /** The photo's width ÷ height. */
  aspect: number;
}

const FACE = /#face=(\d{1,3}(?:\.\d+)?),(\d{1,3}(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?$/;

/** Where a portrait's face usually is when we don't know: centered, upper third. */
export const DEFAULT_FACE_POSITION = "50% 25%";

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

export function faceOf(url: string | null | undefined): Face | null {
  const m = (url ?? "").match(FACE);
  if (!m) return null;
  return { x: clamp(Number(m[1])), y: clamp(Number(m[2])), aspect: m[3] ? Number(m[3]) : 0.75 };
}

export function validFace(v: unknown): Face | null {
  const f = v as Partial<Face> | null;
  if (!f || typeof f !== "object") return null;
  const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (!ok(f.x) || !ok(f.y) || !ok(f.aspect) || f.aspect! <= 0 || f.aspect! > 20) return null;
  return { x: clamp(f.x!), y: clamp(f.y!), aspect: f.aspect! };
}

export function stripFace(url: string): string {
  return url.replace(FACE, "");
}

export function withFace(url: string, face: Face | null): string {
  const bare = stripFace(url);
  return face ? `${bare}#face=${Math.round(face.x)},${Math.round(face.y)},${face.aspect.toFixed(3)}` : bare;
}

/**
 * The object-position (in %) that puts the face in the middle of a box of the
 * given width ÷ height when the photo covers it (object-fit: cover), or as
 * close as the photo's edges allow.
 */
export function facePoint(face: Face, boxAspect: number): { x: number; y: number } {
  const along = (f: number, scaled: number) => (scaled <= 1.0001 ? 50 : clamp(((f / 100) * scaled - 0.5) / (scaled - 1) * 100));
  if (face.aspect > boxAspect) {
    // Wider than the box: the sides are cropped, the height fits.
    return { x: Math.round(along(face.x, face.aspect / boxAspect)), y: 50 };
  }
  return { x: 50, y: Math.round(along(face.y, boxAspect / face.aspect)) };
}

/** CSS object-position for this photo in a box of that shape. */
export function facePosition(url: string | null | undefined, boxAspect = 1): string {
  const f = faceOf(url);
  if (!f) return DEFAULT_FACE_POSITION;
  const p = facePoint(f, boxAspect);
  return `${p.x}% ${p.y}%`;
}

/** Banner (event hero, about 3:1) and card (4:3) framings centered on the face. */
export function framingsForFace(face: Face) {
  const banner = facePoint(face, 3);
  const card = facePoint(face, 4 / 3);
  const square = facePoint(face, 1);
  return { banner, card, square };
}

/** hero_settings with every framing moved onto the face (zoom and darkness kept). */
export function heroSettingsForFace(current: unknown, face: Face): Record<string, unknown> {
  const base = current && typeof current === "object" ? (current as Record<string, unknown>) : {};
  const { banner, card } = framingsForFace(face);
  const oldCard = base.card && typeof base.card === "object" ? (base.card as Record<string, unknown>) : {};
  return { ...base, face, xPosition: banner.x, yPosition: banner.y, card: { ...oldCard, x: card.x, y: card.y } };
}

/**
 * Where to point a crop of a DJ photo in a box of this shape: on the face,
 * unless someone has since moved the banner framing by hand (then theirs).
 */
export function heroPhotoPosition(hero: unknown, boxAspect: number): { x: number; y: number } | null {
  const h = hero && typeof hero === "object" ? (hero as Record<string, unknown>) : {};
  const face = validFace(h.face);
  if (!face) return null;
  const banner = facePoint(face, 3);
  const untouched = (h.xPosition === undefined || h.xPosition === banner.x) && (h.yPosition === undefined || h.yPosition === banner.y);
  return untouched ? facePoint(face, boxAspect) : null;
}
