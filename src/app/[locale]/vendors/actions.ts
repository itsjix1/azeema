"use server";

import { updateTag } from "next/cache";
import { isSlug } from "@/lib/explore/query";
import { reportSchema, reviewSchema } from "@/lib/reviews/validation";
import { asUser } from "@/lib/supabase/as-user";
import { vendorTag } from "@/lib/vendor/public";

// next-intl cannot tell the locale inside a Server Action, so errors are
// returned as keys to translate.
export type ReviewError =
  | "signedOut"
  | "notAllowed"
  | "notFound"
  | "invalid"
  | "tooManyReviews"
  | "tooManyReports"
  | "alreadyReported"
  | "generic";

export type ReviewResult = { error: ReviewError | null };

// Error codes of the database. The first is from limit_reviews() and limit_reports().
const tooMany = "PT429";
const uniqueViolation = "23505";

/** Writes the user's review of a vendor, or changes it. */
export async function saveReview(slug: string, input: unknown): Promise<ReviewResult> {
  return asUser<ReviewResult>(async (supabase, userId) => {
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success || typeof slug !== "string" || !isSlug(slug)) return { error: "invalid" };

    const { data: vendor } = await supabase
      .from("vendors")
      .select("id")
      .eq("slug", slug)
      .maybeSingle()
      .throwOnError();
    if (!vendor) return { error: "notFound" };

    const { data: changed } = await supabase
      .from("reviews")
      .update(parsed.data)
      .eq("vendor_id", vendor.id)
      .eq("author_id", userId)
      .select("id")
      .throwOnError();
    if (changed.length === 0) {
      const { error } = await supabase
        .from("reviews")
        .insert({ ...parsed.data, vendor_id: vendor.id, author_id: userId });
      if (error?.code === tooMany) return { error: "tooManyReviews" };
      if (error) throw error;
    }
    updateTag(vendorTag(slug));
    return { error: null };
  });
}

/** Deletes the user's review of a vendor. */
export async function deleteReview(slug: string): Promise<ReviewResult> {
  return asUser<ReviewResult>(async (supabase, userId) => {
    if (typeof slug !== "string" || !isSlug(slug)) return { error: "invalid" };

    const { data: vendor } = await supabase
      .from("vendors")
      .select("id")
      .eq("slug", slug)
      .maybeSingle()
      .throwOnError();
    if (!vendor) return { error: "notFound" };

    const { data: deleted } = await supabase
      .from("reviews")
      .delete()
      .eq("vendor_id", vendor.id)
      .eq("author_id", userId)
      .select("id")
      .throwOnError();
    if (deleted.length === 0) {
      // Either it is gone already, or the user is not allowed to.
      const { data: remaining } = await supabase
        .from("reviews")
        .select("id")
        .eq("vendor_id", vendor.id)
        .eq("author_id", userId)
        .throwOnError();
      if (remaining.length > 0) return { error: "notAllowed" };
    }
    updateTag(vendorTag(slug));
    return { error: null };
  });
}

/** Reports a vendor or a review to the admins. */
export async function sendReport(input: unknown): Promise<ReviewResult> {
  return asUser<ReviewResult>(async (supabase, userId) => {
    const parsed = reportSchema.safeParse(input);
    if (!parsed.success) return { error: "invalid" };
    const { targetType, targetId, reason, details } = parsed.data;

    const { error } = await supabase.from("reports").insert({
      target_type: targetType,
      target_id: targetId,
      reason,
      details: details || null,
      reporter_id: userId,
    });
    if (error?.code === tooMany) return { error: "tooManyReports" };
    if (error?.code === uniqueViolation) return { error: "alreadyReported" };
    if (error) throw error;
    return { error: null };
  });
}
