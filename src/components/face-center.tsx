"use client";

import { useEffect } from "react";
import { faceOf } from "@/lib/photo-face";

/**
 * Keeps every DJ photo on the site centered on the face, wherever and
 * however big it is shown. A DJ photo carries where its face is
 * ("#face=x,y" on its URL, lib/photo-face); this works out, from the photo's
 * real size and the size of the box it is cropped into, the exact position
 * that puts the face in the middle of the box (or as near as the photo's
 * edges allow). Photos without a known face are shown from the upper third,
 * where faces usually are.
 *
 * An image marked data-keep-position (the framing editors) is left alone.
 */
const DJ_PHOTO = /\/dj-photos\//;

function photoUrlOf(img: HTMLImageElement): string | null {
  const own = img.getAttribute("data-face") || img.getAttribute("src") || "";
  if (own.startsWith("/_next/image")) {
    try {
      return new URL(own, location.origin).searchParams.get("url");
    } catch {
      return null;
    }
  }
  return own || null;
}

function place(img: HTMLImageElement) {
  if (img.hasAttribute("data-keep-position")) return;
  const url = photoUrlOf(img) ?? "";
  const face = faceOf(url) ?? faceOf(img.getAttribute("data-face"));
  if (!face && !DJ_PHOTO.test(url)) return;
  const cs = getComputedStyle(img);
  if (cs.objectFit !== "cover") return;

  let pos: string;
  if (face) {
    const w = img.clientWidth;
    const h = img.clientHeight;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!w || !h || !nw || !nh) return; // not laid out or loaded yet; the load event comes back here
    const scale = Math.max(w / nw, h / nh);
    const W = nw * scale;
    const H = nh * scale;
    const along = (f: number, full: number, box: number) => (full - box < 1 ? 50 : Math.min(100, Math.max(0, (((f / 100) * full - box / 2) / (full - box)) * 100)));
    pos = `${Math.round(along(face.x, W, w))}% ${Math.round(along(face.y, H, h))}%`;
  } else {
    // No face known: keep a framing someone chose; otherwise the upper third.
    if (img.style.objectPosition) return;
    pos = "50% 25%";
  }
  if (img.style.objectPosition !== pos) {
    img.style.objectPosition = pos;
    if (img.style.transformOrigin) img.style.transformOrigin = pos;
  }
}

export function FaceCenter() {
  useEffect(() => {
    const all = () => document.querySelectorAll("img").forEach((i) => place(i as HTMLImageElement));
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement) place(e.target);
    };
    document.addEventListener("load", onLoad, true);
    let queued = false;
    const later = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        all();
      });
    };
    const mo = new MutationObserver(later);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "data-face"] });
    const ro = new ResizeObserver(later);
    ro.observe(document.body);
    window.addEventListener("resize", later);
    all();
    return () => {
      document.removeEventListener("load", onLoad, true);
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", later);
    };
  }, []);
  return null;
}
