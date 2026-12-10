import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminNav } from "@/components/admin/admin-nav";
import { SiteHeader } from "@/components/site-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Admin");
  return { title: t("title"), robots: { index: false } };
}

// Layouts cannot protect what is in them: every page below checks by itself
// that the visitor is an admin.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-10 md:py-10">
        <Suspense fallback={<div className="min-h-11" />}>
          <AdminNav />
        </Suspense>
        <main className="flex min-w-0 flex-col gap-6">{children}</main>
      </div>
    </>
  );
}
