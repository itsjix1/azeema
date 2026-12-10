"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updateDisplayName, type SaveResult } from "@/app/[locale]/account/actions";
import { maxDisplayNameLength } from "@/lib/limits";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

export function DisplayNameForm({ displayName }: { displayName: string }) {
  const t = useTranslations("Account");
  const [result, submit, isPending] = useActionState<SaveResult | null, FormData>(
    updateDisplayName,
    null,
  );

  return (
    <form action={submit} className="flex flex-col gap-4">
      {result && !isPending && (
        <Notice tone={result.status === "saved" ? "success" : "error"}>
          {t(`saveResult.${result.status}`)}
        </Notice>
      )}
      <Field
        label={t("displayName")}
        hint={t("displayNameHint")}
        name="displayName"
        autoComplete="nickname"
        dir="auto"
        maxLength={maxDisplayNameLength}
        defaultValue={result?.value ?? displayName}
      />
      <Button type="submit" disabled={isPending}>
        {isPending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
