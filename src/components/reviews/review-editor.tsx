"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  deleteReview,
  saveReview,
  type ReviewError,
  type ReviewResult,
} from "@/app/[locale]/vendors/actions";
import type { OwnReview } from "@/lib/reviews/data";
import {
  commentSchema,
  maxCommentLength,
  minCommentLength,
  ratingSchema,
} from "@/lib/reviews/validation";
import { Button } from "../ui/button";
import { FieldError, TextAreaField } from "../ui/field";
import { Notice } from "../ui/notice";

/** For the signed-in user, to write, change or delete their review. */
export function ReviewEditor({ slug, review }: { slug: string; review: OwnReview | null }) {
  const t = useTranslations("Reviews");
  // What is being entered, while editing. A rating of 0 is none.
  const [draft, setDraft] = useState<OwnReview | null>(null);
  const [isChecked, setIsChecked] = useState(false);
  const [notice, setNotice] = useState<"saved" | "deleted" | null>(null);
  const [error, setError] = useState<ReviewError | "network" | null>(null);
  const [isPending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  function open(values: OwnReview | null) {
    setDraft(values);
    setIsChecked(false);
    setNotice(null);
    setError(null);
  }

  function run(action: () => Promise<ReviewResult>, done: "saved" | "deleted") {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await action()).error;
      } catch {
        result = "network";
      }
      // The page comes with the result, showing the change.
      startTransition(() => {
        if (result) return setError(result);
        open(null);
        setNotice(done);
      });
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || isPending) return;
    setIsChecked(true);
    if (!ratingSchema.safeParse(draft.rating).success) {
      form.current?.querySelector("input")?.focus();
    } else if (!commentSchema.safeParse(draft.comment).success) {
      form.current?.querySelector("textarea")?.focus();
    } else {
      run(() => saveReview(slug, draft), "saved");
    }
  }

  function remove() {
    if (window.confirm(t("confirmDelete"))) run(() => deleteReview(slug), "deleted");
  }

  const lengths = { min: String(minCommentLength), max: String(maxCommentLength) };
  const errorNotice = error && <Notice tone="error">{t(`errors.${error}`)}</Notice>;

  if (!draft) {
    return (
      <div className="flex flex-col items-start gap-3">
        {notice && <Notice tone="success">{t(notice)}</Notice>}
        {errorNotice}
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            disabled={isPending}
            onClick={() => open(review ?? { rating: 0, comment: "" })}
          >
            {t(review ? "edit" : "write")}
          </Button>
          {review && (
            <Button variant="secondary" disabled={isPending} onClick={remove}>
              {t("delete")}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const isRatingInvalid = isChecked && !ratingSchema.safeParse(draft.rating).success;
  const isCommentInvalid = isChecked && !commentSchema.safeParse(draft.comment).success;
  return (
    <form
      ref={form}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-5 rounded-2xl border border-line p-5"
    >
      <fieldset aria-describedby={isRatingInvalid ? "rating-error" : undefined}>
        <legend className="font-medium">{t("yourRating")}</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((stars) => (
            <label
              key={stars}
              className="relative flex size-12 cursor-pointer items-center justify-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-cocoa"
            >
              <input
                type="radio"
                name="rating"
                value={stars}
                aria-label={t("stars", { count: stars, number: String(stars) })}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                checked={draft.rating === stars}
                onChange={() => setDraft({ ...draft, rating: stars })}
              />
              <Star
                aria-hidden
                className={`size-8 ${stars <= draft.rating ? "fill-gold text-gold" : "text-line-strong"}`}
              />
            </label>
          ))}
        </div>
        {isRatingInvalid && <FieldError id="rating-error">{t("fieldErrors.rating")}</FieldError>}
      </fieldset>
      <TextAreaField
        label={t("yourComment")}
        hint={t("commentHint", lengths)}
        error={isCommentInvalid ? t("fieldErrors.comment", lengths) : undefined}
        name="comment"
        dir="auto"
        maxLength={maxCommentLength}
        value={draft.comment}
        onChange={(event) => setDraft({ ...draft, comment: event.target.value })}
      />
      {errorNotice}
      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="secondary" disabled={isPending} onClick={() => open(null)}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
