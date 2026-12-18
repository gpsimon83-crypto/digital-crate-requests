"use client";

import { useCallback, useRef } from "react";

/**
 * The booking sandbox's "magnetic" main button: on a mouse or trackpad it leans
 * a few pixels toward the pointer and settles back when the pointer leaves.
 * Only the drawing moves (transform); its hit area and keyboard focus stay put.
 * Nothing happens on touch screens or with reduced motion. Add class "magnetic".
 */
export function useMagnetic<T extends HTMLElement>(strength = 0.18) {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback(
    (el: T | null) => {
      cleanup.current?.();
      cleanup.current = null;
      if (!el || typeof window === "undefined") return;
      if (!matchMedia("(pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px, ${(e.clientY - r.top - r.height / 2) * strength * 1.4}px)`;
      };
      const leave = () => (el.style.transform = "");
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      cleanup.current = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerleave", leave);
      };
    },
    [strength]
  );
}
