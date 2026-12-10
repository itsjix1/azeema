import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignupForm } from "@/components/auth/signup-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("signupTitle") };
}

export default async function SignupPage() {
  const t = await getTranslations("Auth");

  return (
    <>
      <h1 className="font-display text-3xl font-bold">{t("signupTitle")}</h1>
      <SignupForm />
    </>
  );
}
