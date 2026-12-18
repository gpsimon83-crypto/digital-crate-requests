"use client";

import { usePathname } from "next/navigation";

/**
 * Fades each new page in (opacity and a few pixels of lift, on the compositor),
 * so moving between pages feels continuous. Only the path restarts it: switching
 * a ?tab= on the same page doesn't. Off with reduced motion (globals.css).
 */
export function PageEnter({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-enter">
      {children}
    </div>
  );
}
