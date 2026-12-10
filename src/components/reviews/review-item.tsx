import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Review } from "@/lib/reviews/data";
import { Rating } from "../ui/rating";

type ReviewItemProps = {
  review: Review;
  vendorName: string;
  /** What can be done with the review. */
  children?: ReactNode;
};

export function ReviewItem({ review, vendorName, children }: ReviewItemProps) {
  const t = useTranslations("Reviews");
  const format = useFormatter();

  return (
    <article className="flex flex-col items-start gap-3">
      <div className="flex flex-col gap-1">
        <p className="font-bold wrap-anywhere">
          <bdi>{review.authorName ?? t("anonymousAuthor")}</bdi>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <Rating value={review.rating} />
          <time dateTime={review.createdAt}>
            {format.dateTime(new Date(review.createdAt), "short")}
          </time>
          {review.isEdited && <span>{t("edited")}</span>}
        </p>
      </div>
      <p dir="auto" className="w-full wrap-anywhere whitespace-pre-line">
        {review.comment}
      </p>
      {review.reply && (
        <div className="w-full rounded-xl border-s-4 border-blush bg-sand px-4 py-3">
          <p className="text-sm font-bold wrap-anywhere">
            {/* Isolated, as it may be in the other language. */}
            {t("replyFrom", { name: `\u2068${vendorName}\u2069` })}
          </p>
          <p dir="auto" className="wrap-anywhere whitespace-pre-line">
            {review.reply}
          </p>
        </div>
      )}
      {children}
    </article>
  );
}
