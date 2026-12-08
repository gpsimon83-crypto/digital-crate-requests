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

/** A brighter, higher-contrast copy of the photo, for faces in dark pictures. */
function brightened(img: HTMLImageElement): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.filter = "brightness(1.8) contrast(1.3)";
  ctx.drawImage(img, 0, 0);
  return c;
}

export async function detectFace(src: Blob | string): Promise<Face | null> {
  let img: HTMLImageElement | null = null;
  try {
    const [faceapi, loaded] = await Promise.all([load(), imageFrom(src)]);
    img = loaded;
    // Several tries: sizes the detector works best at, then a brightened copy
    // for dark photos (dark suits, dark backgrounds, low light).
    const tries: [HTMLImageElement | HTMLCanvasElement, number, number][] = [
      [img, 416, 0.35],
      [img, 608, 0.25],
      [img, 320, 0.25]
    ];
    let faces: Awaited<ReturnType<typeof faceapi.detectAllFaces>> = [];
    for (const [source, inputSize, scoreThreshold] of tries) {
      faces = await faceapi.detectAllFaces(source, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold }));
      if (faces.length) break;
    }
    if (!faces.length) {
      const bright = brightened(img);
      if (bright) {
        for (const inputSize of [416, 608]) {
          faces = await faceapi.detectAllFaces(bright, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.2 }));
          if (faces.length) break;
        }
      }
    }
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
