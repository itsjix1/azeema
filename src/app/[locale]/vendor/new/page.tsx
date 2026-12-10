import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Notice } from "@/components/ui/notice";
import { BlockedNotice } from "@/components/vendor/listing/dashboard";
import { Wizard } from "@/components/vendor/listing/wizard";
import { withLocale } from "@/lib/paths";
import { getUserId } from "@/lib/supabase/server";
import { loadBan, loadLookups, loadOwnVendor } from "@/lib/vendor/load";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing");
  return { title: t("newTitle") };
}

export default async function NewVendorPage({ searchParams }: PageProps<"/[locale]/vendor/new">) {
  const t = await getTranslations("Listing");

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8 sm:py-14">
        <h1 className="font-display text-3xl font-bold">{t("newTitle")}</h1>
        <Suspense fallback={<div className="min-h-96" />}>
          <NewVendor searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function NewVendor({ searchParams }: Pick<PageProps<"/[locale]/vendor/new">, "searchParams">) {
  const [locale, userId, { step }] = await Promise.all([getLocale(), getUserId(), searchParams]);
  if (!userId) redirect(withLocale("/signup?next=/vendor/new", locale));

  const data = await Promise.all([loadOwnVendor(userId), loadBan(userId), loadLookups()]).catch(
    (error) => {
      console.error("The listing could not be loaded", error);
      return null;
    },
  );
  if (!data) {
    const t = await getTranslations("Listing");
    return <Notice tone="error">{t("loadError")}</Notice>;
  }
  const [vendor, ban, lookups] = data;

  if (vendor) {
    // The last steps of the wizard, for example when a phone reloads the page
    // after taking a photo. Anyone else with a vendor belongs on the dashboard.
    const isLastSteps = step === "photos" || step === "publish";
    if (!isLastSteps || vendor.isActive) redirect(withLocale("/dashboard", locale));
  } else if (ban.isBanned) {
    return <BlockedNotice kind="bannedNew" reason={ban.reason} />;
  }

  return <Wizard userId={userId} lookups={lookups} vendor={vendor ?? undefined} />;
}
