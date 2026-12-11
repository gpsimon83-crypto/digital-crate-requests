import { NextResponse } from "next/server";

/**
 * Spotify cover art served from our own address. Some browsers, school
 * networks and blockers block Spotify's image server (i.scdn.co), which left
 * students looking at empty squares. Only i.scdn.co image IDs are accepted.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{40}$/i.test(id)) return new NextResponse(null, { status: 404 });
  try {
    const r = await fetch(`https://i.scdn.co/image/${id}`, { cache: "force-cache" });
    if (!r.ok || !r.body) return new NextResponse(null, { status: 404 });
    const type = r.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return new NextResponse(null, { status: 404 });
    return new NextResponse(r.body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=2592000, s-maxage=2592000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
