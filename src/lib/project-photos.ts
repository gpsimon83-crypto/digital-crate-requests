/**
 * Fallback photos on Project Detail, by event type. A project's own uploads
 * (and a venue's own photo) always win; these only fill empty slots, and are
 * never saved onto the project, so the Crate Request page keeps showing only
 * a banner someone actually uploaded.
 */
import type { EventCategory } from "@/lib/event-category";

const C = (id: string) => `/project/covers/${id}.jpg`;

export const SCHOOL_PHOTOS = {
  exterior: "/project/school/school-exterior.webp",
  gymPanorama: "/project/school/school-gym-panorama.webp",
  gymDoors: "/project/school/school-gym-doors.webp"
} as const;

/** Banner (header) and Event card photos for each event type. */
const BY_TYPE: Record<EventCategory, { banner: string; event: string }> = {
  school_dance: { banner: SCHOOL_PHOTOS.gymPanorama, event: SCHOOL_PHOTOS.gymDoors },
  wedding: { banner: C("venue-03"), event: "/project/reception.jpg" },
  bar_nightclub: { banner: C("venue-04"), event: C("event-05") },
  corporate: { banner: C("venue-05"), event: C("event-04") },
  holiday: { banner: C("cover-04"), event: C("cover-02") },
  private_party: { banner: C("cover-03"), event: C("event-01") },
  consultation: { banner: C("cover-01"), event: C("event-03") },
  other: { banner: C("cover-01"), event: C("event-03") }
};

export function eventTypePhoto(category: EventCategory | null | undefined, slot: "banner" | "event", opts: { school?: boolean } = {}): string {
  const key: EventCategory = opts.school ? "school_dance" : (category ?? "other");
  return (BY_TYPE[key] ?? BY_TYPE.other)[slot];
}

/** Venue card: the venue's own photo, the generic school exterior for schools, else nothing (the card keeps its icon). */
export function venuePhoto(venueCover: string | null | undefined, isSchool: boolean): string | null {
  return venueCover || (isSchool ? SCHOOL_PHOTOS.exterior : null);
}
