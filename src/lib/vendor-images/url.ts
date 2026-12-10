import { getSupabaseEnv } from "@/lib/supabase/env";

export function vendorImageUrl(path: string) {
  return `${getSupabaseEnv().url}/storage/v1/object/public/vendor-images/${path}`;
}
