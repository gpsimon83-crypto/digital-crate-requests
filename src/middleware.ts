import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isStaffRole, accountRole } from "@/lib/roles";
import { hasWorkAccess, workPageAllowed, WORK_HOME } from "@/lib/work-access";

const LOGIN_PATH = "/dj-dashboard/login";
const SIGNUP_PATH = "/dj-dashboard/signup";
const DJ_PREFIX = "/dj-dashboard";
const STAFF_PREFIXES = ["/admin", "/analytics"];

const PORTAL_LOGIN_PATH = "/portal/login";
const PORTAL_SIGNUP_PATH = "/portal/signup";
const PORTAL_PREFIX = "/portal";

const VENUE_LOGIN_PATH = "/venue/login";
const VENUE_PREFIX = "/venue";

const MFA_PATH = "/admin/security/two-factor";

// /portal/tabs/: the portal's built-in design images (public/portal/tabs). Nothing private; they must load
// without a session because the image optimizer fetches them without the visitor's cookies.
const PUBLIC_EXCEPTIONS = [LOGIN_PATH, SIGNUP_PATH, PORTAL_LOGIN_PATH, PORTAL_SIGNUP_PATH, VENUE_LOGIN_PATH, "/portal/tabs/"];

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** "View as DJ" (see src/lib/view-as.ts): read-only while on, and switched off by opening any /admin page. */
const VIEW_AS_COOKIE = "dcdj_view_as";
const VIEW_AS_NAME_COOKIE = "dcdj_view_as_name";
const VIEW_AS_WRITABLE = ["/api/admin/view-as", "/api/auth/logout"];

/**
 * CSRF defence for cookie-authenticated API calls: a browser always sends
 * an Origin header on cross-site POST/PUT/PATCH/DELETE, so any mutation
 * whose Origin isn't this site is refused. Server-to-server callers
 * (Stripe, SignWell, WordPress, cron) send no Origin and are unaffected;
 * they authenticate with their own signatures/secrets.
 */
function originAllowed(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const allowed = new Set<string>([request.nextUrl.origin]);
  for (const o of [process.env.NEXT_PUBLIC_APP_URL, ...(process.env.CSRF_ALLOWED_ORIGINS ?? "").split(",")]) {
    if (o && o.trim()) allowed.add(o.trim().replace(/\/$/, ""));
  }
  return allowed.has(origin);
}

/** Private areas must never be cached by a shared cache or indexed. */
function privateHeaders(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const viewingAs = !!request.cookies.get(VIEW_AS_COOKIE)?.value;

  if (pathname.startsWith("/api/")) {
    if (MUTATING.has(request.method) && !originAllowed(request)) {
      return NextResponse.json({ error: "Cross-site request blocked" }, { status: 403 });
    }
    if (viewingAs && MUTATING.has(request.method) && !VIEW_AS_WRITABLE.some((p) => pathname.startsWith(p))) {
      return NextResponse.json({ error: "You're viewing as a DJ, which is read-only. Exit View as DJ to make changes.", viewAs: true }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (viewingAs && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    const res = NextResponse.redirect(request.nextUrl.clone());
    res.cookies.delete(VIEW_AS_COOKIE);
    res.cookies.delete(VIEW_AS_NAME_COOKIE);
    return res;
  }

  const needsDjAuth = pathname.startsWith(DJ_PREFIX);
  const needsStaffAuth = STAFF_PREFIXES.some((p) => pathname.startsWith(p));
  const needsPortalAuth = pathname.startsWith(PORTAL_PREFIX);
  const needsVenueAuth = pathname === VENUE_PREFIX || pathname.startsWith(`${VENUE_PREFIX}/`);
  const isPublicException = PUBLIC_EXCEPTIONS.some((p) => pathname.startsWith(p));

  if ((!needsDjAuth && !needsStaffAuth && !needsPortalAuth && !needsVenueAuth) || isPublicException) {
    return isPublicException ? privateHeaders(NextResponse.next()) : NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  // Local previews only (never production): the preview's test user, from its cookies.
  const devUser =
    process.env.NODE_ENV !== "production" && process.env.DEV_MEMORY_DB === "1" && request.cookies.get("dev_user")?.value
      ? { id: request.cookies.get("dev_user")!.value, app_metadata: { role: request.cookies.get("dev_role")?.value } as Record<string, unknown> }
      : null;
  const {
    data: { user },
  } = devUser ? { data: { user: devUser } } : await supabase.auth.getUser();

  if (!user) {
    const loginUrl = new URL(needsVenueAuth ? VENUE_LOGIN_PATH : needsPortalAuth ? PORTAL_LOGIN_PATH : LOGIN_PATH, request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Venue partner logins (role set server-side in app_metadata) only get
  // the venue portal; every other area sends them back to it.
  // School staff (also venue logins) open their school's dances in the client
  // portal; the portal's API checks they belong to that school on every call.
  const schoolDancePage = /^\/portal\/events\/[0-9a-f-]{36}(\/(pay|package|plan|invoice))?\/?$/i.test(pathname);
  if (user.app_metadata?.role === "venue" && !needsVenueAuth && !schoolDancePage) {
    return NextResponse.redirect(new URL(VENUE_PREFIX, request.url));
  }

  // /admin and /analytics require an owner/admin/manager role. /dj-dashboard
  // allows any authenticated user (DJs manage their own bookings; staff see everything).
  if (needsStaffAuth) {
    const role = accountRole(user);
    // DJs with Work access (lib/work-access) get the Work tabs and nothing else in /admin.
    const workOnly = !isStaffRole(role) && hasWorkAccess(user);
    if (workOnly && !pathname.startsWith("/admin")) {
      return NextResponse.redirect(new URL(WORK_HOME, request.url));
    }
    if (workOnly && !workPageAllowed(pathname)) {
      return NextResponse.redirect(new URL(WORK_HOME, request.url));
    }
    if (!isStaffRole(role) && !workOnly) {
      const loginUrl = new URL(LOGIN_PATH, request.url);
      loginUrl.searchParams.set("next", pathname);
      loginUrl.searchParams.set("error", "admin_only");
      return NextResponse.redirect(loginUrl);
    }

    // Two-factor for staff. Always enforced for anyone who has set it up
    // (so a stolen password alone can't open /admin); required for every
    // staff account only when ADMIN_MFA_REQUIRED=true. The two-factor page
    // itself stays reachable so nobody is locked out of setting it up.
    if (!pathname.startsWith(MFA_PATH) && !devUser) {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const hasFactor = aal?.nextLevel === "aal2";
      const verified = aal?.currentLevel === "aal2";
      if (!verified && (hasFactor || process.env.ADMIN_MFA_REQUIRED === "true")) {
        const mfaUrl = new URL(MFA_PATH, request.url);
        mfaUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(mfaUrl);
      }
    }
  }

  return privateHeaders(response);
}

export const config = {
  matcher: ["/api/:path*", "/dj-dashboard/:path*", "/admin/:path*", "/analytics/:path*", "/portal/:path*", "/venue", "/venue/:path*"],
};
