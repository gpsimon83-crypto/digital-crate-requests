import type { NextConfig } from "next";

/**
 * Content Security Policy: which outside sites the browser may load code,
 * frames and connections from. Without nonces (see the Next.js CSP guide,
 * "Without Nonces"), so pages stay static; inline scripts are allowed but
 * scripts, frames and connections from any site not listed here are
 * blocked, and the site can't be framed by others or post forms elsewhere.
 * Add a site here when a feature needs a new outside service.
 */
const isDev = process.env.NODE_ENV !== "production";
const supabase = (() => {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return [u.origin, `wss://${u.host}`];
  } catch {
    return [];
  }
})();
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://js.stripe.com https://*.js.stripe.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: data: https:",
  `connect-src 'self' ${supabase.join(" ")} https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://challenges.cloudflare.com${isDev ? " ws: http://127.0.0.1:* http://localhost:*" : ""}`,
  "frame-src 'self' https://challenges.cloudflare.com https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"])
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
  { key: "Content-Security-Policy", value: CSP }
];

const PRIVATE = [
  { key: "Cache-Control", value: "private, no-store, max-age=0" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" }
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Private areas and their APIs are never cached by shared caches or indexed.
      ...["/admin/:path*", "/portal/:path*", "/dj-dashboard/:path*", "/venue/:path*", "/analytics/:path*", "/auth/:path*", "/inquiry/:path*", "/api/portal/:path*", "/api/admin/:path*", "/api/files/:path*", "/api/inquiries/:path*", "/api/flyers", "/api/flyers/designs/:path*"].map((source) => ({ source, headers: PRIVATE }))
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;
