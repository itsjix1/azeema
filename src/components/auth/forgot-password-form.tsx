"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Notice } from "../ui/notice";
import { AuthForm } from "./auth-form";
import { authCallbackUrl } from "./use-next";

export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const linkFailed = useSearchParams().get("error") === "link";
  const [isSent, setIsSent] = useState(false);

  // The same message whether or not the account exists.
  if (isSent) return <Notice tone="success">{t("resetSent")}</Notice>;

  return (
    <AuthForm
      email
      submitLabel={t("sendResetLink")}
      initialError={linkFailed ? "linkExpired" : undefined}
      onSubmit={async ({ email }) => {
        const { error } = await createClient().auth.resetPasswordForEmail(email, {
          redirectTo: authCallbackUrl(locale, "/reset-password"),
        });
        if (!error) setIsSent(true);
        return { error };
      }}
    />
  );
}
