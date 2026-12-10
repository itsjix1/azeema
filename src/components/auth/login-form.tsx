"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import type { AuthErrorKey } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { Notice } from "../ui/notice";
import { TextLink } from "../ui/text-link";
import { AuthForm } from "./auth-form";
import { GoogleButton } from "./google-button";
import { LegalNote } from "./legal-note";
import { useNext } from "./use-next";

// What auth/callback reports.
const errors = new Map<string | null, AuthErrorKey>([
  ["link", "confirmFailed"],
  ["google", "googleFailed"],
]);

export function LoginForm() {
  const t = useTranslations("Auth");
  const next = useNext();
  const searchParams = useSearchParams();

  return (
    <>
      {searchParams.has("deleted") && <Notice tone="success">{t("accountDeleted")}</Notice>}
      <GoogleButton />
      <AuthForm
        email
        password="current"
        submitLabel={t("login")}
        initialError={errors.get(searchParams.get("error"))}
        onSubmit={async (values) => {
          const { error } = await createClient().auth.signInWithPassword(values);
          if (!error) next.go();
          return { error };
        }}
      />
      <div>
        <TextLink href="/forgot-password">{t("forgotLink")}</TextLink>
        <p>
          {t("noAccount")}{" "}
          <TextLink href={{ pathname: "/signup", query: next.query }}>{t("signup")}</TextLink>
        </p>
      </div>
      <LegalNote />
    </>
  );
}
