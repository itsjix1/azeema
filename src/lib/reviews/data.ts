import { cacheLife, cacheTag } from "next/cache";
import { allVendorsTag, vendorTag } from "@/lib/cache-tags";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient, getUserId } from "@/lib/supabase/server";
import { mergeReviewPages, reviewPageSize } from "./validation";

// Everything below throws if the database cannot be read.

type Supabase = Pick<Awaited<ReturnType<typeof createClient>>, "from">;

export type Review = {
  id: string;
  authorId: string;
  /** Null if the author has not chosen a name. */
  authorName: string | null;
  rating: number;
  comment: string;
  reply: string | null;
  createdAt: string;
  isEdited: boolean;
};

export type VendorRating = {
  average: number;
  count: number;
  /** The number of reviews with 1 to 5 stars, in that order. */
  stars: number[];
};

/** Null if there are no reviews. The same for every visitor. */
export async function getVendorRating(vendor: {
  id: string;
  slug: string;
}): Promise<VendorRating | null> {
  return getCachedRating(vendor.id, vendor.slug);
}

async function getCachedRating(vendorId: string, slug: string): Promise<VendorRating | null> {
  "use cache";
  cacheTag(vendorTag(slug), allVendorsTag);
  cacheLife("minutes");

  const { data } = await createPublicClient()
    .rpc("get_vendor_ratings", { vendor_ids: [vendorId] })
    .maybeSingle<{ average: number; review_count: number; stars: number[] }>()
    .throwOnError();
  return data && { average: Number(data.average), count: data.review_count, stars: data.stars };
}

/** The newest reviews, as everyone sees them. */
export async function getPublicReviews(vendor: { id: string; slug: string }, pageCount: number) {
  const pages = Array.from({ length: pageCount }, (_, index) =>
    getCachedReviewPage(vendor.id, vendor.slug, index),
  );
  return mergeReviewPages(await Promise.all(pages));
}

async function getCachedReviewPage(vendorId: string, slug: string, index: number) {
  "use cache";
  cacheTag(vendorTag(slug), allVendorsTag);
  cacheLife("minutes");
  // Without a session, row level security only returns public reviews.
  return fetchReviewPage(createPublicClient(), vendorId, index);
}

/** The newest reviews of a vendor of the signed-in user, public or not. */
export async function loadOwnReviews(vendorId: string, pageCount: number) {
  const supabase = await createClient();
  const pages = Array.from({ length: pageCount }, (_, index) =>
    fetchReviewPage(supabase, vendorId, index),
  );
  return mergeReviewPages(await Promise.all(pages));
}

type Row = {
  id: string;
  author_id: string;
  rating: number;
  comment: string;
  vendor_reply: string | null;
  created_at: string;
  edited_at: string | null;
};

/** One review more than a page has, see mergeReviewPages(). */
async function fetchReviewPage(
  supabase: Supabase,
  vendorId: string,
  index: number,
): Promise<Review[]> {
  const start = index * reviewPageSize;
  const { data: rows } = await supabase
    .from("reviews")
    .select("id, author_id, rating, comment, vendor_reply, created_at, edited_at")
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + reviewPageSize)
    .overrideTypes<Row[], { merge: false }>()
    .throwOnError();
  if (rows.length === 0) return [];

  const { data: authors } = await supabase
    .from("public_profiles")
    .select("id, display_name")
    .in(
      "id",
      rows.map((row) => row.author_id),
    )
    .throwOnError();
  const names = new Map(authors.map(({ id, display_name }) => [id, display_name]));

  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    authorName: names.get(row.author_id) ?? null,
    rating: row.rating,
    comment: row.comment,
    reply: row.vendor_reply,
    createdAt: row.created_at,
    isEdited: row.edited_at !== null,
  }));
}

// ---------------------------------------------------------------------------

export type OwnReview = { rating: number; comment: string };
export type Viewer =
  | { kind: "visitor" }
  | { kind: "owner"; userId: string }
  | { kind: "user"; userId: string; review: OwnReview | null };

/** Who is looking at the page of a vendor. */
export async function getViewer(vendorId: string): Promise<Viewer> {
  const userId = await getUserId();
  if (!userId) return { kind: "visitor" };

  const supabase = await createClient();
  const [vendor, review] = await Promise.all([
    supabase
      .from("vendors")
      .select("id")
      .eq("id", vendorId)
      .eq("owner_id", userId)
      .maybeSingle()
      .throwOnError(),
    supabase
      .from("reviews")
      .select("rating, comment")
      .eq("vendor_id", vendorId)
      .eq("author_id", userId)
      .maybeSingle<OwnReview>()
      .throwOnError(),
  ]);
  if (vendor.data) return { kind: "owner", userId };
  return { kind: "user", userId, review: review.data };
}
