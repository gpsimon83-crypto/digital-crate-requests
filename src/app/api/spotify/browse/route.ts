import { NextRequest, NextResponse } from "next/server";
import { browseTracks, type BrowseTab } from "@/lib/spotify";

const TABS: BrowseTab[] = ["picks", "popular", "top40", "tiktok"];

/** Gallery tabs on the student request page (DJ Picks, Popular, Top 40, TikTok Tracks). Server-side Spotify; no login. */
export async function GET(req: NextRequest) {
  const tab = req.nextUrl.searchParams.get("tab") as BrowseTab | null;
  if (!tab || !TABS.includes(tab)) return NextResponse.json({ error: "Unknown tab" }, { status: 400 });
  try {
    return NextResponse.json({ tracks: await browseTracks(tab) }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600" } });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
