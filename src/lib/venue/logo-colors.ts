/**
 * School colors from a logo: the two most common distinct colors that aren't
 * background (near-white, near-black, transparent or grey). Pixels are
 * bucketed so anti-aliasing doesn't split one color into many.
 */
export function dominantColors(rgba: Uint8ClampedArray | number[], max = 2): string[] {
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const [r, g, b, a] = [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
    if (a < 200) continue;
    const hi = Math.max(r, g, b);
    const lo = Math.min(r, g, b);
    if (hi > 235 && lo > 225) continue; // white background
    if (hi < 28) continue; // black outline
    if (hi - lo < 24 && hi > 60 && hi < 200) continue; // grey shading
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(key, e);
  }
  const ranked = [...buckets.values()].sort((a, b) => b.n - a.n).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n] as const);
  const out: (readonly [number, number, number])[] = [];
  for (const c of ranked) {
    // Skip colors too close to one already picked.
    if (out.some((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) < 90)) continue;
    out.push(c);
    if (out.length >= max) break;
  }
  return out.map((c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase());
}

/** Common school color pairs to start from. */
export const SCHOOL_COLOR_PRESETS: { name: string; primary: string; accent: string }[] = [
  { name: "Navy & gold", primary: "#14213D", accent: "#F2B705" },
  { name: "Maroon & white", primary: "#7A1F2B", accent: "#F4F1EA" },
  { name: "Royal & white", primary: "#1D4ED8", accent: "#F8FAFC" },
  { name: "Green & gold", primary: "#14532D", accent: "#EAB308" },
  { name: "Red & black", primary: "#B91C1C", accent: "#111111" },
  { name: "Purple & gold", primary: "#4C1D95", accent: "#FBBF24" },
  { name: "Orange & black", primary: "#EA580C", accent: "#1C1917" },
  { name: "Columbia & navy", primary: "#0C4A6E", accent: "#7DD3FC" }
];
