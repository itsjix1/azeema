"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { deleteListing, type DeletionResult } from "@/app/[locale]/vendor/actions";
import { DeletionForm } from "../../ui/deletion-form";

export function DeleteListing() {
  const t = useTranslations("Listing.deletion");
  const locale = useLocale();
  const [result, submit, isPending] = useActionState<DeletionResult | null, FormData>(
    deleteListing.bind(null, locale),
    null,
  );

  return (
    <DeletionForm
      id="delete-listing"
      labels={{
        title: t("title"),
        text: t("text"),
        confirm: t("confirm"),
        delete: t("delete"),
        deleting: t("deleting"),
        cancel: t("cancel"),
      }}
      error={result && t(`errors.${result.error}`)}
      submit={submit}
      isPending={isPending}
    />
  );
}
