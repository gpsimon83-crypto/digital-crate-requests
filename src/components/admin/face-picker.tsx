"use client";

import { useState } from "react";
import { ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { detectFace } from "@/lib/detect-face";
import { faceOf, stripFace, type Face } from "@/lib/photo-face";

/**
 * Shows the whole DJ photo with a ring on the face. Tap the face to set it
 * by hand (when the automatic finder misses it, in a dark photo say), or
 * press Find face to try the automatic finder again. Saving centers every
 * crop of the photo on that spot.
 */
export function FacePicker({ djId, photoUrl, onSaved }: { djId: string; photoUrl: string; onSaved: () => void }) {
  const saved = faceOf(photoUrl);
  const [face, setFace] = useState<Face | null>(saved);
  const [busy, setBusy] = useState<"find" | "save" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const changed = !!face && (!saved || saved.x !== face.x || saved.y !== face.y);

  async function save(f: Face) {
    setBusy("save");
    setMsg(null);
    const r = await fetch(`/api/admin/djs/${djId}/face`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ face: f }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return setMsg(j.error || "Couldn't save it.");
    setMsg("Saved. Every crop of this photo is now centered on that spot.");
    onSaved();
  }

  async function find() {
    setBusy("find");
    setMsg(null);
    const f = await detectFace(stripFace(photoUrl));
    setBusy(null);
    if (!f) return setMsg("No face found automatically. Tap the face in the photo instead.");
    setFace(f);
    setMsg("Face found. Press Save to use it.");
  }

  return (
    <div className="flex flex-col gap-2" data-tour="dj-face-picker">
      <p className="text-xs text-muted">Tap the DJ&apos;s face. Every crop of this photo (avatars, cards, banners, the client portal) is centered on that spot.</p>
      <div className="relative mx-auto w-full max-w-[280px] cursor-crosshair overflow-hidden rounded-[10px] border border-border">
        {/* eslint-disable-next-line @next/next/no-img-element -- the whole photo, uncropped, so taps map to the real image */}
        <img
          src={stripFace(photoUrl)}
          alt="Tap the face"
          data-keep-position
          className="block h-auto w-full"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const img = e.currentTarget;
            setFace({
              x: Math.round(((e.clientX - r.left) / r.width) * 100),
              y: Math.round(((e.clientY - r.top) / r.height) * 100),
              aspect: Number((img.naturalWidth / img.naturalHeight || 0.75).toFixed(3))
            });
            setMsg(null);
          }}
        />
        {face && (
          <span
            className="pointer-events-none absolute h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-gold shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]"
            style={{ left: `${face.x}%`, top: `${face.y}%` }}
            aria-hidden
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => void find()} disabled={busy !== null}>
          <ScanFace size={14} aria-hidden /> {busy === "find" ? "Looking…" : "Find face"}
        </Button>
        <Button variant="primary" size="sm" onClick={() => face && void save(face)} disabled={!changed || busy !== null}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
        {!face && <span className="text-xs text-status-pending">No face set for this photo yet.</span>}
      </div>
      {msg && <p className="text-xs" role="status">{msg}</p>}
    </div>
  );
}
