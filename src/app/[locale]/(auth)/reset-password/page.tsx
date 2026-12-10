import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Notice } from "@/components/ui/notice";
import { TextLink } from "@/components/ui/text-link";
import { getUserId } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("resetTitle") };
}

// The emailed link signs the user in on the way here, see auth/callback.
export default async function ResetPasswordPage() {
  const t = await getTranslations("Auth");
  const userId = await getUserId();

  return (
    <>
      <h1 className="font-display text-3xl font-bold">{t("resetTitle")}</h1>
      {userId ? (
        <ResetPasswordForm />
      ) : (
        <>
          <Notice tone="error">{t("errors.linkExpired")}</Notice>
          <TextLink href="/forgot-password">{t("sendResetLink")}</TextLink>
        </>
      )}
    </>
  );
}
