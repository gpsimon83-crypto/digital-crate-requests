import { Suspense } from "react";
import type { Metadata } from "next";
import { VenueEntry } from "@/components/venue/venue-entry";

export const metadata: Metadata = { title: "Partner Portal · Digital Crate DJs" };

export default function VenuePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0b0b0b]" />}>
      <VenueEntry />
    </Suspense>
  );
}
