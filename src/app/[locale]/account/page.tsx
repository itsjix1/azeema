import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { DeleteAccount } from "@/components/account/delete-account";
import { DisplayNameForm } from "@/components/account/display-name-form";
import { SignOutButton } from "@/components/account/sign-out-button";
import { SiteHeader } from "@/components/site-header";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { TextLink } from "@/components/ui/text-link";
import { withLocale } from "@/lib/paths";
import { createClient, getUserId } from "@/lib/supabase/server";

type Props = PageProps<"/[locale]/account">;
type Profile = { display_name: string | null; role: "customer" | "vendor" | "admin" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Account");
  return { title: t("title") };
}

export default async function AccountPage({ searchParams }: Props) {
  const t = await getTranslations("Account");

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold">{t("title")}</h1>
        <Suspense fallback={<div className="min-h-96" />}>
          <AccountDetails searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function AccountDetails({ searchParams }: Pick<Props, "searchParams">) {
  const [t, locale, userId, { listing }] = await Promise.all([
    getTranslations("Account"),
    getLocale(),
    getUserId(),
    searchParams,
  ]);
  if (!userId) redirect(withLocale("/login?next=/account", locale));

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, role")
    .eq("id", userId)
    .maybeSingle<Profile>();

  return (
    <>
      {listing === "deleted" && <Notice tone="success">{t("listingDeleted")}</Notice>}
      {profile ? (
        <Card className="flex flex-col gap-6 p-5 sm:p-6">
          <DisplayNameForm displayName={profile.display_name ?? ""} />
          <div className="border-t border-line pt-5">
            <p className="text-sm text-muted">{t("role")}</p>
            <p className="font-medium">{t(`roles.${profile.role}`)}</p>
            {profile.role === "admin" && (
              <TextLink href="/admin" prefetch={false}>
                {t("adminPanel")}
              </TextLink>
            )}
          </div>
        </Card>
      ) : (
        <Notice tone="error">{t("loadError")}</Notice>
      )}
      <SignOutButton />
      <DeleteAccount />
    </>
  );
}
