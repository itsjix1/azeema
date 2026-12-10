"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { TextLink } from "../ui/text-link";
import { AuthForm } from "./auth-form";
import { useNext } from "./use-next";

export function LoginForm() {
  const t = useTranslations("Auth");
  const next = useNext();
  const linkFailed = useSearchParams().get("error") === "link";

  return (
    <>
      <AuthForm
        email
        password="current"
        submitLabel={t("login")}
        initialError={linkFailed ? "confirmFailed" : undefined}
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
    </>
  );
}
