import { useTranslations } from "next-intl";
import { TextLink } from "./ui/text-link";

export function SiteFooter() {
  const t = useTranslations("Legal");
  return (
    <footer className="border-t border-line">
      <nav
        aria-label={t("label")}
        className="mx-auto flex max-w-5xl flex-wrap justify-center gap-x-6 px-4 py-4 text-sm"
      >
        <TextLink href="/privacy">{t("privacy")}</TextLink>
        <TextLink href="/terms">{t("terms")}</TextLink>
      </nav>
    </footer>
  );
}
