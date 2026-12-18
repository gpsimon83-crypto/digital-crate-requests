"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Slides one highlight to the active tab (like the booking sandbox), instead of each tab
 * drawing its own: transform and width only, measured from the active tab's box. Until it
 * has measured (first paint, no JS) the active tab keeps its own underline or fill.
 */
function useGlide(active: string) {
  const box = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number; w: number; h: number; ready: boolean } | null>(null);
  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>(`[data-tab-key="${CSS.escape(active)}"]`);
      if (!el) return setPos(null);
      const r = el.getBoundingClientRect();
      const b = root.getBoundingClientRect();
      setPos((p) => ({ x: r.left - b.left + root.scrollLeft, y: r.top - b.top + root.scrollTop, w: r.width, h: r.height, ready: !!p }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [active]);
  return { box, pos };
}

export interface TabItem {
  key: string;
  label: string;
}

/**
 * Compact, query-param-driven tab bar shared by every tabbed detail page
 * (admin project detail, portal event page). Each tab is only as wide as
 * its label — no filled backgrounds, no full-width stretch — with a slim
 * gold underline marking the active one.
 */
export function Tabs({
  items,
  active,
  hrefFor,
  className,
  emphasis = false,
  variant = "underline",
  label
}: {
  items: readonly TabItem[];
  active: string;
  hrefFor: (key: string) => string;
  className?: string;
  /** Bolder, roomier labels: active tab bold, others regular weight, underline sitting on the divider (project detail). */
  emphasis?: boolean;
  /** "pill": segmented buttons sized to their labels (planning pages, My Gigs). */
  variant?: "underline" | "pill";
  /** Accessible name for the row. */
  label?: string;
}) {
  const { box, pos } = useGlide(active);
  const glide = (pill: boolean) =>
    pos ? (
      <span
        aria-hidden="true"
        className={cn("tab-glide", pill && "pill bg-gold")}
        style={
          pill
            ? // A pill keeps its rounded ends: it moves with transform and takes its new width at once.
              { width: pos.w, height: pos.h, transform: `translate(${pos.x}px, ${pos.y}px)`, transition: pos.ready ? undefined : "none" }
            : { transform: `translateX(${pos.x}px) scaleX(${pos.w / 100})`, transition: pos.ready ? undefined : "none" }
        }
      />
    ) : null;
  if (variant === "pill")
    return (
      // Links to separate addresses, so this is navigation (aria-current), not an ARIA tablist.
      <nav ref={box} aria-label={label ?? "Sections"} className={cn("relative -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]", className)}>
        {glide(true)}
        <ul className="relative z-[1] flex w-max flex-wrap gap-2 sm:w-auto">
          {items.map((t) => (
            <li key={t.key}>
              <Link
                href={hrefFor(t.key)}
                data-tab-key={t.key}
                aria-current={active === t.key ? "page" : undefined}
                className={cn(
                  "btn-press inline-flex h-10 items-center whitespace-nowrap rounded-full border px-4 text-sm transition-[color,border-color,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
                  active === t.key ? cn("border-gold font-semibold text-[var(--on-gold,#1a140a)]", !pos && "bg-gold") : "border-border text-foreground/85 hover:border-gold/60 hover:text-foreground"
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  if (emphasis)
    return (
      // Divider drawn inside the box (inset shadow) so the active underline can sit on it even while the row scrolls.
      <div ref={box as React.RefObject<HTMLDivElement | null>} className={cn("relative flex gap-2 overflow-x-auto overflow-y-hidden px-1 shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:thin] sm:gap-8", className)} role="tablist">
        {glide(false)}
        {items.map((t) => (
          <Link
            key={t.key}
            href={hrefFor(t.key)}
            data-tab-key={t.key}
            role="tab"
            aria-selected={active === t.key}
            className={cn(
              "whitespace-nowrap rounded-t-[6px] border-b-2 px-3 pb-3 pt-2 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold",
              active === t.key ? cn("font-bold text-foreground", pos ? "border-transparent" : "border-gold") : "border-transparent font-normal text-foreground/80 hover:text-foreground"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
    );
  return (
    <div ref={box as React.RefObject<HTMLDivElement | null>} className={cn("relative flex gap-1 overflow-x-auto border-b border-border", className)} role="tablist">
      {glide(false)}
      {items.map((t) => (
        <Link
          key={t.key}
          href={hrefFor(t.key)}
          data-tab-key={t.key}
          role="tab"
          aria-selected={active === t.key}
          className={cn(
            "whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50",
            active === t.key ? cn("text-foreground", pos ? "border-transparent" : "border-gold") : "border-transparent text-muted hover:text-foreground"
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
