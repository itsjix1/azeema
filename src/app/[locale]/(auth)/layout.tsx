import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";

export default function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10 sm:py-16">
        {/* The forms read the query string, which is only known per request. */}
        <Suspense fallback={<div className="min-h-96" />}>{children}</Suspense>
      </main>
    </>
  );
}
