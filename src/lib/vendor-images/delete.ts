import type { Supabase } from "@/lib/supabase/as-user";

/** Deletes photo files of the signed-in user, or throws. */
export async function deletePhotos(supabase: Supabase, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from("vendor-images").remove(paths);
  if (error) throw error;
}
