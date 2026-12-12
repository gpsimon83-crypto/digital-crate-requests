import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { devMemoryDb, memoryUserClient } from "@/lib/dev/memory-db";

export async function createClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  // Local previews only (never production): the preview's signed-in test user.
  if (devMemoryDb()) return memoryUserClient(cookieStore.get("dev_user")?.value) as unknown as SupabaseClient;

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // called from a Server Component; ignore if middleware refreshes sessions
          }
        },
      },
    }
  );
}
