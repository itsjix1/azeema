// What reviews, replies and reports must be like. The database enforces the
// same rules. No imports from this project, so that
// tests/reviews-validation.test.mjs can load this file as it is.
import { z } from "zod";

export const minCommentLength = 10;
export const maxCommentLength = 1000;
export const maxReplyLength = 1000;
export const maxDetailsLength = 500;

export const reportReasons = ["spam", "fake", "offensive", "wrong_info", "other"] as const;
export type ReportReason = (typeof reportReasons)[number];
export type ReportTarget = "vendor" | "review";

/** Text without spaces around it. Characters are counted the way the database does. */
const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((value) => {
      const { length } = [...value];
      return length >= min && length <= max;
    });

export const ratingSchema = z.int().min(1).max(5);
export const commentSchema = text(minCommentLength, maxCommentLength);
export const reviewSchema = z.object({ rating: ratingSchema, comment: commentSchema });
export const replySchema = text(1, maxReplyLength);
export const reportSchema = z.object({
  targetType: z.enum(["vendor", "review"]),
  targetId: z.guid(),
  reason: z.enum(reportReasons),
  details: text(0, maxDetailsLength),
});

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

export const reviewPageSize = 10;
const maxPage = 50;

/** How many pages of reviews to show, from the ?reviews= parameter. */
export function parseReviewPages(value: unknown): number {
  const pages = Number(typeof value === "string" ? value : 1);
  return Number.isInteger(pages) && pages >= 1 ? Math.min(pages, maxPage) : 1;
}

/**
 * The reviews of several pages. Each page comes with one review more than it
 * shows, which tells whether there is a page after it. Pages can overlap if a
 * review was added before all of them were read.
 */
export function mergeReviewPages<T extends { id: string }>(pages: T[][]) {
  const shown = new Map<string, T>();
  for (const page of pages) {
    for (const review of page.slice(0, reviewPageSize)) shown.set(review.id, review);
  }
  const hasMore = pages.length < maxPage && (pages.at(-1)?.length ?? 0) > reviewPageSize;
  return { reviews: [...shown.values()], hasMore };
}
