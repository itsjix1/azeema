import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabaseEnv } from "./env";

/**
 * Refreshes the session if it has expired. The new cookies are written to the
 * request straight away, so that whatever handles it next sees them.
 * `applyTo` must then be called on the response that is finally returned, to
 * send them to the browser.
 */
export async function refreshSession(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnv();
  const writes: ((response: NextResponse) => void)[] = [];

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        writes.push((response) => {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          // Keeps shared caches from storing a response that sets a session.
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        });
      },
    },
  });

  const { data } = await supabase.auth.getClaims();

  return {
    supabase,
    userId: data?.claims.sub ?? null,
    applyTo<T extends NextResponse>(response: T): T {
      for (const write of writes) write(response);
      return response;
    },
  };
}
