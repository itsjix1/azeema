"use client";

import { Suspense } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/** Keeps the query string, which is only known per request. */
export function LanguageSwitcher() {
  return (
    <Suspense fallback={<LanguageLinks query="" />}>
      <LanguageLinksWithQuery />
    </Suspense>
  );
}

function LanguageLinksWithQuery() {
  return <LanguageLinks query={useSearchParams().toString()} />;
}

function LanguageLinks({ query }: { query: string }) {
  const t = useTranslations("LanguageSwitcher");
  const currentLocale = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={t("label")} className="flex gap-4">
      {routing.locales
        .filter((locale) => locale !== currentLocale)
        .map((locale) => (
          <Link
            key={locale}
            href={query ? `${pathname}?${query}` : pathname}
            locale={locale}
            lang={locale}
            className="inline-flex min-h-11 items-center text-sm text-muted hover:text-cocoa"
          >
            {t(locale)}
          </Link>
        ))}
    </nav>
  );
}
