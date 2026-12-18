"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const HOLD_MS = 1000;

/**
 * Signing an agreement: press and hold for a second (a bar fills), let go
 * early to cancel. Keyboard users press Enter or Space and it signs at once;
 * with reduced motion a single press signs. While the signature saves it
 * keeps its size and says "Signing…", then shows a tick; on failure the
 * caller's error shows and the button is ready again.
 */
export function HoldToSign({ onConfirm, disabled, label = "Hold to sign", className }: { onConfirm: () => Promise<boolean | void>; disabled?: boolean; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "holding" | "saving" | "done">("idle");
  const [hint, setHint] = useState<string | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  // The bar moves through its own style, not React state: no re-render on every frame.
  const setProgress = (p: number, animate = false) => {
    const el = meter.current;
    if (!el) return;
    el.style.transition = animate ? "transform .2s cubic-bezier(0.23,1,0.32,1)" : "none";
    el.style.transform = `scaleX(${p})`;
  };
  const t0 = useRef(0);
  const raf = useRef(0);
  const reduce = useRef(false);
  useEffect(() => {
    reduce.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    return () => cancelAnimationFrame(raf.current);
  }, []);

  async function confirm() {
    cancelAnimationFrame(raf.current);
    setProgress(1);
    setState("saving");
    setHint(null);
    const ok = await onConfirm().catch(() => false);
    if (ok === false) {
      setState("idle");
      setProgress(0, true);
      return;
    }
    setState("done");
  }

  function tick() {
    const p = Math.min(1, (performance.now() - t0.current) / HOLD_MS);
    setProgress(p);
    if (p >= 1) void confirm();
    else raf.current = requestAnimationFrame(tick);
  }

  function release() {
    if (state !== "holding") return;
    cancelAnimationFrame(raf.current);
    setState("idle");
    setProgress(0, true);
    setHint("Let go early, so nothing was signed. Hold until the bar fills.");
  }

  const busy = state === "saving" || state === "done";
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={disabled || busy}
        aria-describedby="hold-to-sign-how"
        className={cn(
          "btn-glow text-black relative inline-flex min-h-[50px] w-fit select-none items-center justify-center gap-2 overflow-hidden rounded-2xl px-7 py-3.5 text-sm font-bold tracking-wide disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50",
          disabled && "opacity-40",
          className
        )}
        style={{ background: "linear-gradient(155deg, var(--gold-light), var(--gold) 55%)", touchAction: "none" }}
        onPointerDown={(e) => {
          if (e.button !== 0 || disabled || busy) return;
          if (reduce.current) return void confirm();
          setHint(null);
          setState("holding");
          t0.current = performance.now();
          raf.current = requestAnimationFrame(tick);
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onClick={(e) => {
          // Keyboard (Enter/Space) clicks have detail 0: sign without holding.
          if (e.detail === 0 && !busy && !disabled) void confirm();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span ref={meter} aria-hidden="true" className="absolute inset-0 origin-left bg-black/25" style={{ transform: "scaleX(0)" }} />
        <span className="relative inline-flex items-center gap-2">
          {state === "done" && <Check size={16} aria-hidden />}
          {state === "holding" ? "Keep holding…" : state === "saving" ? "Signing…" : state === "done" ? "Signed" : label}
        </span>
      </button>
      <p id="hold-to-sign-how" className="text-xs text-muted">
        Press and hold to sign; let go to cancel. With a keyboard, press Enter.
      </p>
      {hint && (
        <p role="status" className="text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
