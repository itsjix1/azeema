import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("Auth");

  return (
    <>
      <h1 className="font-display text-3xl font-bold">{t("forgotTitle")}</h1>
      <p className="text-muted">{t("forgotText")}</p>
      <ForgotPasswordForm />
    </>
  );
}
