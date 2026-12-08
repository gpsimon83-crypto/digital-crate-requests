"use client";

import type { Face } from "@/lib/photo-face";

/**
 * Finds the main face in a photo, in the browser, with a small detector
 * model served from /models (the photo isn't sent anywhere for this).
 * Returns null when there's no clear face; then the usual upper-third
 * position is used.
 */
type FaceApi = typeof import("@vladmandic/face-api");
let api: Promise<FaceApi> | null = null;

async function load(): Promise<FaceApi> {
  api ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    await faceapi.nets.tinyFaceDetector.loadFromUri("/models");
    return faceapi;
  })();
  return api;
}

function imageFrom(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read the photo"));
    // A stored photo is read through this site's own image service, so the
    // browser lets the detector look at it whatever the storage's CORS rules.
    img.src = typeof src === "string" ? (src.startsWith("http") ? `/_next/image?url=${encodeURIComponent(src)}&w=640&q=80` : src) : URL.createObjectURL(src);
  });
}

export async function detectFace(src: Blob | string): Promise<Face | null> {
  let img: HTMLImageElement | null = null;
  try {
    const [faceapi, loaded] = await Promise.all([load(), imageFrom(src)]);
    img = loaded;
    const faces = await faceapi.detectAllFaces(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }));
    if (!faces.length) return null;
    // The biggest face is the person the photo is of.
    const main = faces.reduce((a, b) => (b.box.area > a.box.area ? b : a));
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;
    return {
      x: Math.round(((main.box.x + main.box.width / 2) / w) * 100),
      y: Math.round(((main.box.y + main.box.height / 2) / h) * 100),
      aspect: Number((w / h).toFixed(3))
    };
  } catch {
    return null;
  } finally {
    if (img && typeof src !== "string") URL.revokeObjectURL(img.src);
  }
}
