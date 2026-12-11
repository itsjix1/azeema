import { updateTag } from "next/cache";
import { vendorTag } from "@/lib/cache-tags";
import type { Supabase } from "@/lib/supabase/as-user";
import { deletePhotos } from "@/lib/vendor-images/delete";

// Error codes of check_listing_deletion().
const problems = new Map<string, "blocked" | "notFound">([
  ["PT403", "blocked"],
  ["PT404", "notFound"],
]);

/** Deletes a listing of the signed-in user with its photos, or returns why it cannot. */
export async function deleteOwnListing(supabase: Supabase, vendorId: string) {
  const args = { vendor_id: vendorId };
  const check = await supabase.rpc("check_listing_deletion", args);
  if (check.error) return toProblem(check.error);

  const { data: vendor } = await supabase
    .from("vendors")
    .select("slug, vendor_images(storage_path)")
    .eq("id", vendorId)
    .single<{ slug: string; vendor_images: { storage_path: string }[] }>()
    .throwOnError();

  try {
    // First, while there still is an owner who may delete the files.
    await deletePhotos(
      supabase,
      vendor.vendor_images.map(({ storage_path }) => storage_path),
    );
    // Refuses if there still are photos.
    const { error } = await supabase.rpc("delete_own_listing", args);
    if (error) return toProblem(error);
  } finally {
    // Even a failure halfway has changed something.
    updateTag(vendorTag(vendor.slug));
  }
  return null;
}

function toProblem(error: { code: string }) {
  const problem = problems.get(error.code);
  if (!problem) throw error;
  return problem;
}
