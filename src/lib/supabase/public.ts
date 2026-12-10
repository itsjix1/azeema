import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";

/** Without a session: for what is the same for every visitor, such as in caches. */
export function createPublicClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
