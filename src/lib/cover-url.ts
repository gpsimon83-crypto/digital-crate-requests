/** A Spotify cover (i.scdn.co) through our own /api/spotify/cover, so blockers can't hide it. Other URLs pass through. */
export function coverUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  const m = /^https:\/\/i\.scdn\.co\/image\/([a-f0-9]{40})$/i.exec(u);
  return m ? `/api/spotify/cover/${m[1]}` : u;
}
