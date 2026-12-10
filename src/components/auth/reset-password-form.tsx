"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Notice } from "../ui/notice";
import { TextLink } from "../ui/text-link";
import { AuthForm } from "./auth-form";

export function ResetPasswordForm() {
  const t = useTranslations("Auth");
  const [isDone, setIsDone] = useState(false);

  if (isDone) {
    return (
      <>
        <Notice tone="success">{t("resetDone")}</Notice>
        <TextLink href="/account">{t("goToAccount")}</TextLink>
      </>
    );
  }

  return (
    <AuthForm
      password="new"
      submitLabel={t("savePassword")}
      onSubmit={async ({ password }) => {
        const { error } = await createClient().auth.updateUser({ password });
        if (!error) setIsDone(true);
        return { error };
      }}
    />
  );
}
