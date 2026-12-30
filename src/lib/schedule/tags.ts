/** Strength tags the office can give DJs, and the kind of night a venue location runs (same words, so they match). */
export const STRENGTH_TAGS = ["peak_saturday", "sunday_funday", "clean_school", "wedding_mc", "open_format", "busy_room", "lounge", "throwbacks", "country", "latin", "hip_hop"];

export const tagLabel = (t: string) => t.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
