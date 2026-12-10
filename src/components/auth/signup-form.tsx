"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Notice } from "../ui/notice";
import { TextLink } from "../ui/text-link";
import { AuthForm } from "./auth-form";
import { GoogleButton } from "./google-button";
import { LegalNote } from "./legal-note";
import { useNext } from "./use-next";

export function SignupForm() {
  const t = useTranslations("Auth");
  const next = useNext();
  const [isSent, setIsSent] = useState(false);

  return (
    <>
      {isSent ? (
        <Notice tone="success">{t("signupSent")}</Notice>
      ) : (
        <>
          <GoogleButton />
          <AuthForm
            email
            password="new"
            submitLabel={t("signup")}
            onSubmit={async (values) => {
              const { data, error } = await createClient().auth.signUp({
                ...values,
                options: { emailRedirectTo: next.callbackUrl() },
              });
              // There is a session only if email confirmation is turned off.
              if (data.session) next.go();
              else if (!error) setIsSent(true);
              return { error };
            }}
          />
          <LegalNote />
        </>
      )}
      <p>
        {t("haveAccount")}{" "}
        <TextLink href={{ pathname: "/login", query: next.query }}>{t("login")}</TextLink>
      </p>
    </>
  );
}
