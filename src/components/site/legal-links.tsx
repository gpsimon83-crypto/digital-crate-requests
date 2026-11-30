import Link from "next/link";
import { LEGAL_LINKS } from "@/lib/legal";
import { cn } from "@/lib/utils";

/** Privacy Policy · Terms · Accessibility, for the footer of every public page. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={cn("flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted", className)} data-tour="legal-links">
      {LEGAL_LINKS.map((l, i) => (
        <span key={l.href} className="flex items-center gap-3">
          {i > 0 && <span aria-hidden="true">&middot;</span>}
          <Link href={l.href} className="underline-offset-2 hover:text-gold hover:underline">
            {l.label}
          </Link>
        </span>
      ))}
    </nav>
  );
}

/** "By sending/creating … you agree to …" under a public form's button. */
export function AgreeNote({ action, className }: { action: string; className?: string }) {
  return (
    <p className={cn("text-[11px] leading-snug text-muted", className)}>
      By {action} you agree to our{" "}
      <Link href="/terms" className="underline underline-offset-2 hover:text-gold" target="_blank">
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" className="underline underline-offset-2 hover:text-gold" target="_blank">
        Privacy Policy
      </Link>
      .
    </p>
  );
}
