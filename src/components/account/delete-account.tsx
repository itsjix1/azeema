"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { deleteAccount, type DeletionResult } from "@/app/[locale]/account/actions";
import { DeletionForm } from "../ui/deletion-form";

export function DeleteAccount() {
  const t = useTranslations("Account.deletion");
  const locale = useLocale();
  const [result, submit, isPending] = useActionState<DeletionResult | null, FormData>(
    deleteAccount.bind(null, locale),
    null,
  );

  return (
    <DeletionForm
      id="delete-account"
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
