import { BottomNav } from "@/components/guest/bottom-nav";
import { FloatingParticles } from "@/components/ui/floating-particles";
import { Logo } from "@/components/site/logo";
import { LegalLinks } from "@/components/site/legal-links";

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh bg-background">
      <FloatingParticles />
      <div className="relative z-10 mx-auto max-w-md pb-24">
        <div className="flex items-center justify-center gap-2 pt-5">
          <span className="glow-ring">
            <Logo variant="icon" size={28} />
          </span>
          <span className="gold-text-gradient text-xs font-bold uppercase tracking-[2px]">
            Crate Requests
          </span>
        </div>
        {children}
        <LegalLinks className="mt-8 px-5" />
      </div>
      <BottomNav />
    </div>
  );
}
