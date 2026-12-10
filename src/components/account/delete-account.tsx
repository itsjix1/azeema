"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { deleteAccount, type DeletionResult } from "@/app/[locale]/account/actions";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

export function DeleteAccount() {
  const t = useTranslations("Account.deletion");
  const locale = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const [result, submit, isPending] = useActionState<DeletionResult | null, FormData>(
    deleteAccount.bind(null, locale),
    null,
  );

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="min-h-11 cursor-pointer self-start font-medium text-danger underline underline-offset-4"
      >
        {t("title")}
      </button>
    );
  }
  return (
    <section
      aria-labelledby="delete-account"
      className="flex flex-col gap-4 rounded-2xl border border-danger p-5 sm:p-6"
    >
      <h2 id="delete-account" className="text-lg font-bold text-danger">
        {t("title")}
      </h2>
      <p>{t("text")}</p>
      <form action={submit} className="flex flex-col gap-4">
        {result && !isPending && <Notice tone="error">{t(`errors.${result.error}`)}</Notice>}
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" name="confirm" required className="size-5 shrink-0 accent-cocoa" />
          {t("confirm")}
        </label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? t("deleting") : t("delete")}
          </Button>
          <Button variant="secondary" disabled={isPending} onClick={() => setIsOpen(false)}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </section>
  );
}
