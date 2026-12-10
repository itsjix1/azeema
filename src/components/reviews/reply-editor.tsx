"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { replyToReview, type ListingError } from "@/app/[locale]/vendor/actions";
import { maxReplyLength, replySchema } from "@/lib/reviews/validation";
import { Button } from "../ui/button";
import { TextAreaField } from "../ui/field";
import { Notice } from "../ui/notice";

/** For the owner of a listing, to reply to a review or change the reply. */
export function ReplyEditor({ reviewId, reply }: { reviewId: string; reply: string | null }) {
  const t = useTranslations("Reviews");
  const tErrors = useTranslations("Listing.errors");
  const router = useRouter();
  // What is being entered, while editing.
  const [draft, setDraft] = useState<string | null>(null);
  const [isInvalid, setIsInvalid] = useState(false);
  const [error, setError] = useState<ListingError | "network" | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function open(text: string | null) {
    setDraft(text);
    setIsInvalid(false);
    setError(null);
    setIsSaved(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    setError(null);
    setIsInvalid(!replySchema.safeParse(draft).success);
    if (!replySchema.safeParse(draft).success) return;
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await replyToReview(reviewId, draft)).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        if (result) return setError(result);
        open(null);
        setIsSaved(true);
        router.refresh();
      });
    });
  }

  if (draft === null) {
    return (
      <>
        {isSaved && <Notice tone="success">{t("reply.saved")}</Notice>}
        <Button size="sm" variant="secondary" onClick={() => open(reply ?? "")}>
          {t(reply ? "reply.edit" : "reply.write")}
        </Button>
      </>
    );
  }
  return (
    <form noValidate onSubmit={submit} className="flex w-full flex-col gap-4">
      <TextAreaField
        label={t("reply.label")}
        hint={t("reply.hint")}
        error={isInvalid ? t("reply.error") : undefined}
        name="reply"
        dir="auto"
        maxLength={maxReplyLength}
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {error && <Notice tone="error">{tErrors(error)}</Notice>}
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
