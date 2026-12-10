import { Suspense } from "react";
import { CircleUser } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { withLocale } from "@/lib/paths";
import { getUserId } from "@/lib/supabase/server";
import { LoginLink } from "./auth/login-link";
import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { Button } from "./ui/button";

const accountClasses =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-sm text-cocoa";

export function SiteHeader() {
  const t = useTranslations();
  const locale = useLocale();

  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link
          href="/"
          className="flex items-center gap-2 font-display text-2xl font-bold text-cocoa"
        >
          <Logo className="size-8 shrink-0 sm:size-9" />
          {/* There is no room for it on the smallest phones. */}
          <span className="max-[22.4rem]:sr-only">{t("Site.name")}</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-5">
          <Suspense>
            <LanguageSwitcher />
          </Suspense>
          {/* Depends on the session, so it is left out of the static page. */}
          <Suspense fallback={<span className="min-w-11" />}>
            <AccountLink />
          </Suspense>
          <Button href={withLocale("/vendor/new", locale)} size="sm" className="max-sm:px-3">
            <span className="sm:hidden">{t("Home.listServiceShort")}</span>
            <span className="max-sm:hidden">{t("Home.listService")}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}

async function AccountLink() {
  const [t, userId] = await Promise.all([getTranslations("Account"), getUserId()]);
  if (!userId) return <LoginLink className={accountClasses} />;

  return (
    <Link href="/account" className={accountClasses}>
      <CircleUser aria-hidden className="size-6" />
      <span className="max-sm:sr-only">{t("title")}</span>
    </Link>
  );
}
