import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/* A school dance (clean versions only, one blocked artist) and the request flow students use. */
type Row = Record<string, unknown>;
const EVENT = "11111111-1111-4111-8111-111111111111";
const event: Row = { id: EVENT, venue_id: "v1", status: "confirmed", guest_request_settings: {}, entitlements: { live_requests: true } };
const saved: Row[] = [];
let spotify: "up" | "down" = "up";
const TRACKS: Record<string, Row> = {
  "4uLU6hMCjMI75M1A2tKUQC": { id: "4uLU6hMCjMI75M1A2tKUQC", title: "Clean Song", artist: "Good Band", albumArt: "https://i.scdn.co/a.jpg", explicit: false },
  "7ouMYWpwJ422jRcDASZB7P": { id: "7ouMYWpwJ422jRcDASZB7P", title: "Loud Song", artist: "Good Band", albumArt: null, explicit: true },
  "0VjIjW4GlUZAMYd2vXMi3b": { id: "0VjIjW4GlUZAMYd2vXMi3b", title: "Any Song", artist: "Blocked Artist", albumArt: null, explicit: false }
};

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const api = { select: () => api, eq: () => api, maybeSingle: async () => ({ data: event, error: null }) };
      return api;
    }
  })
}));
vi.mock("@/lib/venue/school-server", () => ({
  venueKinds: async () => ({ kinds: new Map([["v1", { venue_type: "school", music_rules: { cleanOnly: true, blockedArtists: ["Blocked Artist"], blockedSongs: [], note: "" } }]]) })
}));
vi.mock("@/lib/data/requests", () => ({ createSongRequest: async (r: Row) => (saved.push(r), { id: `req${saved.length}`, status: "pending", song_title: r.songTitle, artist: r.artist }) }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/spotify", () => ({
  searchTracks: async (q: string) => (spotify === "down" ? Promise.reject(new Error("down")) : q.includes("Typed Song") ? [{ id: "x", albumArt: "s.jpg", albumArtLarge: "https://i.scdn.co/typed.jpg" }] : []),
  getTrack: async (id: string) => {
    if (spotify === "down") throw new Error("Spotify track lookup failed: 503");
    return TRACKS[id] ?? null;
  }
}));

const { POST } = await import("@/app/api/requests/create-intent/route");
const send = (body: Row) => POST(new NextRequest("https://www.cratesdjs.com/api/requests/create-intent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: EVENT, amountCents: 0, ...body }) }));

beforeEach(() => {
  saved.length = 0;
  spotify = "up";
  event.status = "confirmed";
  event.guest_request_settings = {};
});

describe("a student requests a song picked from Spotify search", () => {
  it("is saved for the DJ with the track ID, the title and artist from Spotify, and the cover", async () => {
    const r = await send({ spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC", songTitle: "anything the browser says", artist: "x" });
    expect(r.status).toBe(200);
    expect(saved[0]).toMatchObject({ eventId: EVENT, songTitle: "Clean Song", artist: "Good Band", spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC", albumArtUrl: "https://i.scdn.co/a.jpg", explicit: false, isPaid: false });
  });

  it("the school's rules use Spotify's explicit flag, not the browser's", async () => {
    const r = await send({ spotifyTrackId: "7ouMYWpwJ422jRcDASZB7P", songTitle: "Loud Song", artist: "Good Band", explicit: false });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/clean versions only/i);
    expect(saved).toHaveLength(0);
  });

  it("a blocked artist is refused", async () => {
    expect((await send({ spotifyTrackId: "0VjIjW4GlUZAMYd2vXMi3b", songTitle: "Any Song" })).status).toBe(422);
    expect(saved).toHaveLength(0);
  });

  it("a made-up track ID is refused", async () => {
    const r = await send({ spotifyTrackId: "AAAAAAAAAAAAAAAAAAAAAA", songTitle: "Fake" });
    expect(r.status).toBe(400);
    expect(saved).toHaveLength(0);
  });

  it("when Spotify is down, the request still goes through with what the student picked (rules still apply)", async () => {
    spotify = "down";
    expect((await send({ spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC", songTitle: "Clean Song", artist: "Good Band" })).status).toBe(200);
    expect(saved[0]).toMatchObject({ songTitle: "Clean Song", spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC" });
    expect((await send({ spotifyTrackId: "7ouMYWpwJ422jRcDASZB7P", songTitle: "Loud Song", artist: "Good Band", explicit: true })).status).toBe(422);
  });

  it("adding a song manually goes through the same checks", async () => {
    expect((await send({ songTitle: "Typed Song", artist: "Good Band" })).status).toBe(200);
    expect(saved[0]).toMatchObject({ songTitle: "Typed Song", spotifyTrackId: null, albumArtUrl: "https://i.scdn.co/typed.jpg" });
    expect((await send({ songTitle: "Typed Song", artist: "Blocked Artist" })).status).toBe(422);
  });

  it("nothing is saved when requests are paused or the dance isn't confirmed", async () => {
    event.guest_request_settings = { requestsPaused: true };
    expect((await send({ spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC" })).status).toBe(423);
    event.guest_request_settings = {};
    event.status = "inquiry";
    expect((await send({ spotifyTrackId: "4uLU6hMCjMI75M1A2tKUQC" })).status).toBe(403);
    expect(saved).toHaveLength(0);
  });
});
