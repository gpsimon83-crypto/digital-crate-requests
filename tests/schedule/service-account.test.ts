import { describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, createVerify } from "node:crypto";


describe("calendar service account", () => {
  it("signs a read-only token request that Google can verify, and caches the token", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: "crm-calendar@test.iam.gserviceaccount.com",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n")
    });
    const fetchMock = vi.fn(async (_u: string, init: RequestInit) => {
      const assertion = new URLSearchParams(String(init.body)).get("assertion")!;
      const [h, p, sig] = assertion.split(".");
      const v = createVerify("RSA-SHA256");
      v.update(`${h}.${p}`);
      expect(v.verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
      const claims = JSON.parse(Buffer.from(p, "base64url").toString());
      expect(claims.scope).toBe("https://www.googleapis.com/auth/calendar.readonly");
      expect(claims.iss).toBe("crm-calendar@test.iam.gserviceaccount.com");
      return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const sa = await import("@/lib/google-service-account");
    expect(sa.serviceAccountConfigured()).toBe(true);
    expect(await sa.serviceAccountToken()).toBe("tok");
    expect(await sa.serviceAccountToken()).toBe("tok");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
