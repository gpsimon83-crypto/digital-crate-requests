"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Bell, ChevronDown, LogOut } from "lucide-react";

/**
 * The client portal's top bar. exitHref: staff looking at a client's view get
 * "Exit client view", straight back to the admin area (it also ends "Act as"
 * on test projects). Clients never see it.
 */
export function PortalTopHeader({ eventId, firstName, exitHref }: { eventId?: string; firstName: string | null; exitHref?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/portal/login");
    router.refresh();
  }

  return (
    <header className="flex items-center justify-between border-b border-border bg-background px-[4%] py-4">
      <div className="flex items-center gap-3">
        <Link href="/portal" className="font-display text-xl italic">
          Digital Crate DJs
        </Link>
        <span className="h-4 w-px bg-border" />
        <span className="text-[10px] font-semibold uppercase tracking-[2px] text-muted">Client Experience</span>
      </div>

      <div className="flex items-center gap-4">
        {exitHref && (
          <button
            type="button"
            onClick={() => {
              document.cookie = "dcdj_test_role=; path=/; max-age=0";
              router.push(exitHref);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#4c86ff]/40 bg-[#eaf1ff] px-3 py-1.5 text-xs font-semibold text-[#24418a] hover:bg-[#dbe7ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c86ff]"
            data-testid="exit-client-view"
            data-tour="exit-client-view"
          >
            <LogOut size={13} aria-hidden /> Exit client view
          </button>
        )}
        <Link href={eventId ? `/portal/events/${eventId}?tab=conversations` : "/portal"} aria-label="Conversations" className="text-muted hover:text-foreground">
          <Bell size={18} />
        </Link>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold" style={{ background: "var(--foreground)", color: "var(--background)" }}>
              {firstName ? firstName.charAt(0).toUpperCase() : "?"}
            </span>
            <span className="hidden sm:inline">Hi, {firstName ?? "there"}</span>
            <ChevronDown size={14} className="text-muted" />
          </button>
          {open && (
            <div className="absolute right-0 top-full z-20 mt-2 w-40 rounded-[10px] border border-border bg-card py-1 shadow-lg">
              <button onClick={handleSignOut} className="block w-full px-3 py-2 text-left text-sm hover:bg-black/5">
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
