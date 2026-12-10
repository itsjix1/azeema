import { getTranslations } from "next-intl/server";
import { loadOwnReviews } from "@/lib/reviews/data";
import { parseReviewPages } from "@/lib/reviews/validation";
import { Card } from "../ui/card";
import { Notice } from "../ui/notice";
import { LoadMoreReviews } from "./load-more";
import { ReplyEditor } from "./reply-editor";
import { ReviewItem } from "./review-item";

type OwnReviewsProps = {
  vendorId: string;
  vendorName: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Where the owner of a listing replies to its reviews. */
export async function OwnReviews({ vendorId, vendorName, searchParams }: OwnReviewsProps) {
  const t = await getTranslations("Reviews");
  const pageCount = parseReviewPages((await searchParams).reviews);
  const found = await loadOwnReviews(vendorId, pageCount).catch((error) => {
    console.error("The reviews could not be loaded", error);
    return null;
  });

  return (
    <Card className="flex flex-col gap-5 p-5">
      <h2 className="text-xl font-bold">{t("title")}</h2>
      {!found && <Notice tone="error">{t("loadError")}</Notice>}
      {found?.reviews.length === 0 && <p className="text-muted">{t("reply.empty")}</p>}
      {found && found.reviews.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {found.reviews.map((review) => (
            <li key={review.id} className="py-5 first:pt-0 last:pb-0">
              <ReviewItem review={review} vendorName={vendorName}>
                <ReplyEditor reviewId={review.id} reply={review.reply} />
              </ReviewItem>
            </li>
          ))}
        </ul>
      )}
      {found?.hasMore && <LoadMoreReviews path="/dashboard" pageCount={pageCount} />}
    </Card>
  );
}
