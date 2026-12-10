import { updateTag } from "next/cache";
import { vendorTag } from "@/lib/cache-tags";
import type { Supabase } from "@/lib/supabase/as-user";

// Error codes of check_account_deletion().
const problems = new Map<string, "blocked" | "lastAdmin">([
  ["PT403", "blocked"],
  ["PT409", "lastAdmin"],
]);

/** Deletes the signed-in user and everything that is theirs, or returns why it cannot. */
export async function deleteOwnAccount(supabase: Supabase, userId: string) {
  const check = await supabase.rpc("check_account_deletion");
  if (check.error) return toProblem(check.error);

  const [vendors, reviews] = await Promise.all([
    supabase
      .from("vendors")
      .select("slug, vendor_images(storage_path)")
      .eq("owner_id", userId)
      .throwOnError(),
    supabase
      .from("reviews")
      .select("vendors(slug)")
      .eq("author_id", userId)
      // Null for a listing that is hidden, and so in no cache.
      .overrideTypes<{ vendors: { slug: string } | null }[], { merge: false }>()
      .throwOnError(),
  ]);

  try {
    // First, while there still is an owner who may delete the files.
    const paths = vendors.data.flatMap(({ vendor_images }) =>
      vendor_images.map(({ storage_path }) => storage_path as string),
    );
    if (paths.length > 0) {
      const { error } = await supabase.storage.from("vendor-images").remove(paths);
      if (error) throw error;
    }
    // Refuses if there still are photos.
    const { error } = await supabase.rpc("delete_own_account");
    if (error) return toProblem(error);
  } finally {
    // Even a failure halfway has changed something.
    const changed = [...vendors.data, ...reviews.data.flatMap(({ vendors }) => vendors ?? [])];
    for (const { slug } of changed) updateTag(vendorTag(slug));
  }
  return null;
}

function toProblem(error: { code: string }) {
  const problem = problems.get(error.code);
  if (!problem) throw error;
  return problem;
}
