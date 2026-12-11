import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

let fail = false;
vi.mock("@/lib/spotify", () => ({
  browseTracks: async (tab: string) => {
    if (fail) throw new Error("Spotify auth failed: 503");
    return [{ id: "4uLU6hMCjMI75M1A2tKUQC", title: `${tab} song`, artist: "A", albumArt: null, albumArtLarge: null, explicit: false }];
  }
}));
const { GET } = await import("@/app/api/spotify/browse/route");
const get = (tab: string) => GET(new NextRequest(`https://www.cratesdjs.com/api/spotify/browse?tab=${tab}`));

describe("gallery tabs on the student page", () => {
  it("serves each tab and refuses anything else", async () => {
    for (const t of ["picks", "popular", "top40", "tiktok"]) expect((await (await get(t)).json()).tracks[0].title).toBe(`${t} song`);
    expect((await get("secret")).status).toBe(400);
  });
  it("says Spotify is down instead of showing an empty tab", async () => {
    fail = true;
    expect((await get("picks")).status).toBe(502);
    fail = false;
  });
});
