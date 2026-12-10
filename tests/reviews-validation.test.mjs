// What is accepted as a review, reply or report, and pages of reviews.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mergeReviewPages,
  parseReviewPages,
  replySchema,
  reportReasons,
  reportSchema,
  reviewSchema,
} from "../src/lib/reviews/validation.ts";

const accepts = (schema, value) => schema.safeParse(value).success;

for (const [name, comment, expected] of [
  ["9 characters", "a".repeat(9), false],
  ["10 characters", "a".repeat(10), true],
  ["spaces do not count", `${"a".repeat(9)}    `, false],
  ["5 emojis are 5 characters", "🎂".repeat(5), false],
  ["1000 characters", "ع".repeat(1000), true],
  ["1001 characters", "ع".repeat(1001), false],
  ["not a text", 1234567890, false],
]) {
  test(`comment: ${name}`, () =>
    assert.equal(accepts(reviewSchema, { rating: 5, comment }), expected));
}

test("comment: spaces around it are removed", () => {
  const { comment } = reviewSchema.parse({ rating: 5, comment: "  A good comment\n" });
  assert.equal(comment, "A good comment");
});

for (const rating of [0, 6, 4.5, "5", null, undefined]) {
  test(`rating: ${JSON.stringify(rating)} is refused`, () =>
    assert.equal(accepts(reviewSchema, { rating, comment: "A good comment" }), false));
}

test("reply", () => {
  assert.equal(accepts(replySchema, "   "), false);
  assert.equal(accepts(replySchema, "Thanks"), true);
  assert.equal(accepts(replySchema, "a".repeat(1001)), false);
});

test("report", () => {
  const report = {
    targetType: "vendor",
    targetId: "11111111-1111-1111-1111-111111111111",
    reason: "spam",
    details: "",
  };
  for (const reason of reportReasons) assert.ok(accepts(reportSchema, { ...report, reason }));
  assert.equal(accepts(reportSchema, { ...report, reason: "boring" }), false);
  assert.equal(accepts(reportSchema, { ...report, targetType: "user" }), false);
  assert.equal(accepts(reportSchema, { ...report, targetId: "1" }), false);
  assert.equal(accepts(reportSchema, { ...report, details: "a".repeat(501) }), false);
});

// ---------------------------------------------------------------------------
test("pages: from an address", () => {
  for (const [value, expected] of [
    ["3", 3],
    ["1000", 50],
    ["0", 1],
    ["-1", 1],
    ["1.5", 1],
    ["x", 1],
    ["", 1],
    [undefined, 1],
    [["2", "3"], 1],
  ]) {
    assert.equal(parseReviewPages(value), expected);
  }
});

const numbers = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, index) => ({ id: String(from + index) }));
const ids = (pages) => mergeReviewPages(pages).reviews.map(({ id }) => Number(id));

test("pages: 10 at a time, and whether there are more", () => {
  assert.deepEqual(mergeReviewPages([[]]), { reviews: [], hasMore: false });
  assert.equal(mergeReviewPages([numbers(1, 10)]).hasMore, false);
  assert.equal(mergeReviewPages([numbers(1, 11)]).hasMore, true);
  assert.equal(ids([numbers(1, 11)]).length, 10);
  assert.equal(ids([numbers(1, 11), numbers(11, 12)]).length, 12);
  assert.equal(mergeReviewPages([numbers(1, 11), numbers(11, 12)]).hasMore, false);
});

test("pages: a review on two of them is shown once", () => {
  assert.equal(ids([numbers(1, 11), numbers(10, 15)]).length, 15);
});
