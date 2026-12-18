"use client";

import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from "react";

type Variant = "primary" | "secondary" | "text" | "icon" | "destructive" | "cta" | "cta-outline";
type Size = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Show the working state (spinner, same size, no second click). Set it yourself for forms; an onClick that returns a promise sets it on its own. */
  pending?: boolean;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: "bg-gold text-[#1A140A] border border-transparent hover:brightness-[1.06]",
  secondary: "bg-transparent text-foreground border border-black/15 hover:border-gold",
  text: "bg-transparent text-gold border border-transparent hover:underline px-1.5",
  icon: "bg-transparent text-muted border border-transparent hover:text-foreground hover:bg-black/5",
  destructive: "bg-transparent text-status-declined border border-status-declined/30 hover:bg-status-declined/10",
  cta: "btn-glow text-black border border-transparent",
  ["cta-outline"]: "btn-glow bg-transparent border-2 border-gold text-foreground hover:bg-gold/5"
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-9 px-4 text-sm"
};

const ICON_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9"
};

// Press feedback: a quick squeeze on the compositor (transform only), off with reduced motion.
const PRESS = "btn-press transition-[color,background-color,border-color,transform] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)]";

const CTA_CLASSES = cn("relative overflow-hidden inline-flex items-center justify-center gap-2 rounded-2xl px-7 py-3.5 text-sm font-bold tracking-wide min-h-[50px] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50", PRESS);

/**
 * The one button system for Admin, DJ Dashboard, and Client Portal.
 * primary/secondary/text/icon/destructive cover routine toolbar actions;
 * cta/cta-outline are the large gold CTA for conversion-critical actions
 * (pay, sign, book, wizard progression) — use them deliberately, not as
 * the default "gold button," or every action ends up the same size again.
 *
 * Like the booking sandbox: every button squeezes slightly when pressed, and
 * one whose onClick returns a promise (any async handler) shows a spinner,
 * keeps its size and ignores more clicks until the work finishes.
 */
export function Button({ className, variant = "secondary", size = "md", style, pending, onClick, children, ...props }: ButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  const [auto, setAuto] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const busy = pending ?? auto;

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (busy) {
      e.preventDefault();
      return;
    }
    const result = (onClick as ((e: MouseEvent<HTMLButtonElement>) => unknown) | undefined)?.(e);
    if (result && typeof (result as Promise<unknown>).then === "function") {
      setWidth(ref.current?.offsetWidth ?? null);
      setAuto(true);
      // The handler reports its own errors; this only ends the working state.
      (result as Promise<unknown>)
        .catch(() => {})
        .finally(() => {
          if (live.current) setAuto(false);
        });
    }
  }

  const cta = variant === "cta" || variant === "cta-outline";
  const content = busy ? (
    <>
      <span className="btn-spinner" aria-hidden="true" />
      {children}
      {cta && <span className="btn-fill" aria-hidden="true" />}
    </>
  ) : (
    children
  );
  const busyStyle = busy && width ? { minWidth: width } : undefined;

  if (cta) {
    return (
      <button
        ref={ref}
        aria-busy={busy || undefined}
        data-busy={busy || undefined}
        className={cn(CTA_CLASSES, VARIANT_CLASSES[variant], busy && "cursor-progress", className)}
        style={variant === "cta" ? { background: "linear-gradient(155deg, var(--gold-light), var(--gold) 55%)", ...busyStyle, ...style } : { ...busyStyle, ...style }}
        onClick={handleClick}
        {...props}
      >
        {content}
      </button>
    );
  }

  return (
    <button
      ref={ref}
      aria-busy={busy || undefined}
      data-busy={busy || undefined}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50",
        PRESS,
        variant === "icon" ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        busy && "cursor-progress",
        className
      )}
      style={{ ...busyStyle, ...style }}
      onClick={handleClick}
      {...props}
    >
      {content}
    </button>
  );
}
