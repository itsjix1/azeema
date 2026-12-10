import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Notice } from "@/components/ui/notice";
import { Dashboard } from "@/components/vendor/listing/dashboard";
import { withLocale } from "@/lib/paths";
import { getUserId } from "@/lib/supabase/server";
import { loadBan, loadLookups, loadOwnVendor } from "@/lib/vendor/load";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing");
  return { title: t("dashboardTitle") };
}

export default async function DashboardPage() {
  const t = await getTranslations("Listing");

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8 sm:py-14">
        <h1 className="font-display text-3xl font-bold">{t("dashboardTitle")}</h1>
        <Suspense fallback={<div className="min-h-96" />}>
          <OwnDashboard />
        </Suspense>
      </main>
    </>
  );
}

async function OwnDashboard() {
  const [locale, userId] = await Promise.all([getLocale(), getUserId()]);
  if (!userId) redirect(withLocale("/login?next=/dashboard", locale));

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
  if (!vendor) redirect(withLocale("/vendor/new", locale));

  return <Dashboard vendor={vendor} ban={ban} lookups={lookups} />;
}
