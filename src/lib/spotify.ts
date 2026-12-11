let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) throw new Error(`Spotify auth failed: ${res.status}`);
  const data = await res.json();
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
  return cachedToken.value;
}

export async function searchTracks(query: string, limit = 8, offset = 0) {
  const token = await getAccessToken();
  const url = new URL("https://api.spotify.com/v1/search");
  url.searchParams.set("q", query);
  url.searchParams.set("type", "track");
  // Spotify allows at most 10 results per search for this app.
  url.searchParams.set("limit", String(Math.min(10, Math.max(1, limit))));
  if (offset) url.searchParams.set("offset", String(offset));

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify search failed: ${res.status}`);
  const data = await res.json();

  return (data.tracks?.items ?? []).map((t: SpotifyTrack) => ({
    id: t.id,
    title: t.name,
    artist: t.artists.map((a) => a.name).join(", "),
    albumArt: t.album?.images?.[2]?.url ?? t.album?.images?.[0]?.url ?? null,
    /** 300px cover for gallery cards. */
    albumArtLarge: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url ?? null,
    explicit: t.explicit,
    durationMs: t.duration_ms,
  }));
}

export type BrowseTab = "picks" | "popular" | "top40" | "tiktok";
type BrowseTrack = Awaited<ReturnType<typeof searchTracks>>[number];

/**
 * Starter lists for the student gallery tabs. Spotify's own charts and
 * editorial playlists aren't open to this app's access level, so DJ Picks and
 * TikTok Tracks are hand-picked here (edit freely) and Popular / Top 40 come
 * from Spotify search filters.
 */
const PICKS: [string, string][] = [
  ["golden hour", "JVKE"], ["Espresso", "Sabrina Carpenter"], ["Uptown Funk", "Mark Ronson"], ["Mr. Brightside", "The Killers"],
  ["September", "Earth, Wind & Fire"], ["Shut Up and Dance", "WALK THE MOON"], ["Levitating", "Dua Lipa"], ["Cupid Shuffle", "Cupid"],
  ["Don't Stop Believin'", "Journey"], ["Party in the U.S.A.", "Miley Cyrus"], ["As It Was", "Harry Styles"], ["Cha Cha Slide", "DJ Casper"]
];
const TIKTOK: [string, string][] = [
  ["APT.", "ROSÉ"], ["Birds of a Feather", "Billie Eilish"], ["Good Luck, Babe!", "Chappell Roan"], ["Pink Pony Club", "Chappell Roan"],
  ["Die With A Smile", "Lady Gaga"], ["Please Please Please", "Sabrina Carpenter"], ["Million Dollar Baby", "Tommy Richman"], ["Water", "Tyla"],
  ["Lovin On Me", "Jack Harlow"], ["Texas Hold 'Em", "Beyoncé"], ["Lose Control", "Teddy Swims"], ["Beautiful Things", "Benson Boone"]
];
const browseCache = new Map<BrowseTab, { at: number; tracks: BrowseTrack[] }>();

export async function browseTracks(tab: BrowseTab): Promise<BrowseTrack[]> {
  const hit = browseCache.get(tab);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.tracks;
  let tracks: BrowseTrack[];
  if (tab === "picks" || tab === "tiktok") {
    const list = tab === "picks" ? PICKS : TIKTOK;
    // Prefer the clean version when Spotify has one (school dances are often clean-only).
    const found = await Promise.all(
      list.map(([title, artist]) =>
        searchTracks(`track:${title} artist:${artist}`, 5)
          .then((r: BrowseTrack[]) => r.find((t) => !t.explicit) ?? r[0] ?? null)
          .catch(() => null)
      )
    );
    tracks = found.filter((t): t is BrowseTrack => !!t);
    if (!tracks.length) throw new Error("Spotify browse returned nothing");
  } else {
    const year = new Date().getFullYear();
    const q = tab === "popular" ? `year:${year - 1}-${year}` : `genre:pop year:${year - 1}-${year}`;
    // Two pages of 10, with only songs that have a cover, no repeats.
    const pages = await Promise.all([searchTracks(q, 10, 0), searchTracks(q, 10, 10).catch(() => [])]);
    const seen = new Set<string>();
    tracks = pages.flat().filter((t) => t.albumArtLarge && !seen.has(t.id) && (seen.add(t.id), true));
    if (!tracks.length) throw new Error("Spotify browse returned nothing");
  }
  browseCache.set(tab, { at: Date.now(), tracks });
  return tracks;
}

/**
 * One track by its Spotify ID, so the server can trust what a guest picked
 * (title, artist and the explicit flag come from Spotify, not the browser).
 * Null when the ID isn't a track; throws when Spotify can't be reached.
 */
export async function getTrack(id: string) {
  if (!/^[A-Za-z0-9]{22}$/.test(id)) return null;
  const token = await getAccessToken();
  const res = await fetch(`https://api.spotify.com/v1/tracks/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Spotify track lookup failed: ${res.status}`);
  const t = (await res.json()) as SpotifyTrack;
  return {
    id: t.id,
    title: t.name,
    artist: t.artists.map((a) => a.name).join(", "),
    albumArt: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url ?? null,
    explicit: t.explicit
  };
}

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album?: { images?: { url: string }[] };
  explicit: boolean;
  duration_ms: number;
}

/**
 * Looks up a track's release year via Spotify search. This is the only
 * enrichment field Spotify can still reliably provide for this app —
 * genre (via track or artist objects) and audio-features (energy, BPM)
 * both return stripped/403 responses at this app's access tier, verified
 * directly against the live API rather than assumed.
 */
export async function lookupTrackYear(artist: string, title: string): Promise<number | null> {
  const token = await getAccessToken();
  const url = new URL("https://api.spotify.com/v1/search");
  url.searchParams.set("q", `track:${title} artist:${artist}`);
  url.searchParams.set("type", "track");
  url.searchParams.set("limit", "1");

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const data = await res.json();
  const releaseDate: string | undefined = data.tracks?.items?.[0]?.album?.release_date;
  if (!releaseDate) return null;
  const year = parseInt(releaseDate.slice(0, 4), 10);
  return Number.isNaN(year) ? null : year;
}
