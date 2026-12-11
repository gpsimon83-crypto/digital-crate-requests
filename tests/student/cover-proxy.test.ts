import { afterEach, describe, expect, it, vi } from "vitest";
import { coverUrl } from "@/lib/cover-url";

const ID = "ab67616d00001e020af4476af141051c728ee8b9";

describe("Spotify covers come from our own address", () => {
  it("rewrites i.scdn.co covers and leaves anything else alone", () => {
    expect(coverUrl(`https://i.scdn.co/image/${ID}`)).toBe(`/api/spotify/cover/${ID}`);
    expect(coverUrl("https://example.com/x.jpg")).toBe("https://example.com/x.jpg");
    expect(coverUrl(null)).toBeNull();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("serves the image with a long cache, and only for Spotify image IDs", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/spotify/cover/[id]/route");
    const ok = await GET(new Request("https://x"), { params: Promise.resolve({ id: ID }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    expect(ok.headers.get("cache-control")).toMatch(/max-age=2592000/);
    expect(fetchMock).toHaveBeenCalledWith(`https://i.scdn.co/image/${ID}`, expect.anything());
    const bad = await GET(new Request("https://x"), { params: Promise.resolve({ id: "../../etc/passwd" }) });
    expect(bad.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
