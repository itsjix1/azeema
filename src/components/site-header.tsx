import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "./language-switcher";
import { Button } from "./ui/button";

export function SiteHeader() {
  const t = useTranslations();

  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="font-display text-2xl font-bold text-cocoa">
          {t("Site.name")}
        </Link>
        <div className="flex items-center gap-3 sm:gap-5">
          <Suspense>
            <LanguageSwitcher />
          </Suspense>
          <Button href="#list-your-service" size="sm">
            {t("Home.listService")}
          </Button>
        </div>
      </div>
    </header>
  );
}
