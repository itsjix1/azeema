import { useFormatter, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  getPublicReviews,
  getVendorRating,
  getViewer,
  type VendorRating,
  type Viewer,
} from "@/lib/reviews/data";
import { parseReviewPages } from "@/lib/reviews/validation";
import { getUserId } from "@/lib/supabase/server";
import { Notice } from "../ui/notice";
import { Rating } from "../ui/rating";
import { LoadMoreReviews } from "./load-more";
import { ReportButton } from "./report-button";
import { ReviewEditor } from "./review-editor";
import { ReviewItem } from "./review-item";

type ReviewsProps = {
  vendor: { id: string; slug: string; name: string };
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** The reviews on the public page of a vendor. */
export async function Reviews({ vendor, searchParams }: ReviewsProps) {
  const t = await getTranslations("Reviews");
  const pageCount = parseReviewPages((await searchParams).reviews);
  // Prerendering stops here, which must not be caught as an error below.
  await getUserId();
  const found = await Promise.all([
    getVendorRating(vendor),
    getPublicReviews(vendor, pageCount),
    getViewer(vendor.id),
  ]).catch((error) => {
    console.error("The reviews could not be loaded", error);
    return null;
  });

  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-5">
      <h2 id="reviews" className="font-display text-2xl font-bold">
        {t("title")}
      </h2>
      {found ? (
        <ReviewsContent
          vendor={vendor}
          rating={found[0]}
          {...found[1]}
          viewer={found[2]}
          pageCount={pageCount}
        />
      ) : (
        <Notice tone="error">{t("loadError")}</Notice>
      )}
    </section>
  );
}

type ReviewsContentProps = Awaited<ReturnType<typeof getPublicReviews>> & {
  vendor: ReviewsProps["vendor"];
  rating: VendorRating | null;
  viewer: Viewer;
  pageCount: number;
};

function ReviewsContent(props: ReviewsContentProps) {
  const { vendor, rating, reviews, hasMore, viewer, pageCount } = props;
  const t = useTranslations("Reviews");
  const path = `/vendors/${vendor.slug}`;

  return (
    <>
      {rating ? <Summary rating={rating} /> : <p className="text-muted">{t("none")}</p>}
      {viewer.kind === "visitor" && (
        <Link
          href={{ pathname: "/login", query: { next: path } }}
          className="inline-flex min-h-11 items-center justify-center self-start rounded-full border border-cocoa px-6 font-medium text-cocoa hover:bg-sand"
        >
          {t("write")}
        </Link>
      )}
      {viewer.kind === "user" && <ReviewEditor slug={vendor.slug} review={viewer.review} />}
      {reviews.length > 0 && (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {reviews.map((review) => (
            <li key={review.id} className="py-5">
              <ReviewItem review={review} vendorName={vendor.name}>
                {viewer.kind !== "visitor" && viewer.userId !== review.authorId && (
                  <ReportButton targetType="review" targetId={review.id} />
                )}
              </ReviewItem>
            </li>
          ))}
        </ul>
      )}
      {hasMore && <LoadMoreReviews path={path} pageCount={pageCount} />}
    </>
  );
}

function Summary({ rating }: { rating: VendorRating }) {
  const t = useTranslations("Reviews");
  const format = useFormatter();

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-sand p-5">
      <p className="flex flex-wrap items-center gap-x-3 text-xl">
        <Rating value={rating.average} />
        <span className="text-base text-muted">
          {t("count", { count: rating.count, number: format.number(rating.count, "integer") })}
        </span>
      </p>
      <ul aria-label={t("distribution")} className="flex flex-col gap-1.5 text-sm">
        {[5, 4, 3, 2, 1].map((stars) => {
          const count = rating.stars[stars - 1];
          return (
            <li key={stars} className="flex items-center gap-3">
              <span className="w-24 shrink-0">
                {t("stars", { count: stars, number: String(stars) })}
              </span>
              <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-cream">
                <span
                  className="block h-full rounded-full bg-gold"
                  style={{ width: `${(count / rating.count) * 100}%` }}
                />
              </span>
              <span className="min-w-6 text-end">{format.number(count, "integer")}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
