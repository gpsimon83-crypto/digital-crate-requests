import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { LegalLinks } from "@/components/site/legal-links";
import { LEGAL } from "@/lib/legal";

/** The shell for the Privacy Policy, Terms and Accessibility pages. */
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="flex items-center justify-between border-b border-black/8 px-6 py-4 sm:px-10">
        <Link href="/" className="flex items-center gap-2">
          <Logo variant="icon" brand="crates-djs" size={28} />
          <span className="text-sm font-semibold tracking-wide">{LEGAL.business}</span>
        </Link>
        <Link href="/" className="text-xs font-semibold uppercase tracking-widest text-gold hover:underline">
          Home
        </Link>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12 sm:px-8" id="main">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">{LEGAL.business}</p>
        <h1 className="mt-2 font-display text-4xl font-light">{title}</h1>
        <p className="mt-2 text-xs text-muted">Last updated {LEGAL.updated}</p>
        <p className="mt-6 text-[15px] leading-relaxed">{intro}</p>
        <div className="legal-body mt-8 space-y-8 text-[15px] leading-relaxed [&_a]:text-[var(--gold-text)] [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">{children}</div>
      </main>
      <footer className="flex flex-col items-center gap-3 border-t border-black/8 px-6 py-8 text-xs text-muted">
        <LegalLinks />
        <p>&copy; 2026 {LEGAL.business}. All rights reserved.</p>
      </footer>
    </div>
  );
}

export const Mail = () => <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
