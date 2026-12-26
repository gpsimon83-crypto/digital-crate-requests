import { UPDATES } from "@/lib/whats-new";

/**
 * Walkthroughs the office can send to DJs (Admin → DJ Walkthroughs). Each id
 * is a walkthrough in TOURS (src/lib/tours.ts) whose steps all run in the DJ
 * portal (/dj-dashboard). The title and summary come from its What's New
 * entry unless given here. When a new DJ feature gets a walkthrough, add its
 * id here too (newest first) so the office can send it.
 */
export interface DjWalkthrough {
  id: string;
  title: string;
  summary: string;
  /** YYYY-MM-DD the walkthrough was added. */
  added: string;
}

export const DJ_PORTAL_TOUR = "dj-portal-tour";

const LIST: { id: string; title?: string; summary?: string; added?: string }[] = [
  {
    id: DJ_PORTAL_TOUR,
    title: "Tour of the DJ portal",
    summary: "Every part of the DJ portal: home, My Gigs, Gig Offers, Calendar & Availability, Tasks, Messages, Meetings, Music & Crates, the Flyer Creator, Documents, My Earnings, My Profile and Services.",
    added: "2026-12-02"
  },
  { id: "2026-12-25-dj-matching-tabs" },
  { id: "2026-12-18-dj-smooth-motion" },
  { id: "2026-12-17-dj-website-look" },
  { id: "2026-12-16-dj-agreement" },
  { id: "2026-12-11-radar-open-in-pool" },
  { id: "2026-12-11-radar-my-connections" },
  { id: "2026-12-11-dj-drive-radar" },
  { id: "2026-11-28-echo-colour" },
  { id: "2026-11-27-photo-echo" },
  { id: "2026-11-27-animate-image-effects" },
  { id: "2026-11-23-flyer-animator" },
  { id: "2026-11-23-animate-layers-undo" },
  { id: "2026-11-23-flyer-animate" },
  { id: "2026-11-21-flyer-mask" },
  { id: "2026-11-20-dj-night-template" },
  { id: "2026-11-20-effects-any-layers" },
  { id: "2026-11-20-flyer-photo-effects" },
  { id: "2026-11-15-flyer-date-badges" },
  { id: "2026-11-15-flyer-shapes" }
];

export const DJ_WALKTHROUGHS: DjWalkthrough[] = LIST.map((w) => {
  const u = UPDATES.find((x) => x.id === w.id);
  return { id: w.id, title: w.title ?? u?.title ?? w.id, summary: w.summary ?? u?.summary ?? "", added: w.added ?? u?.date ?? "" };
});

export const djWalkthrough = (id: string) => DJ_WALKTHROUGHS.find((w) => w.id === id) ?? null;
