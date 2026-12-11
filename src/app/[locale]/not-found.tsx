import { useLocale, useTranslations } from "next-intl";
import { SiteHeader } from "@/components/site-header";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { withLocale } from "@/lib/paths";

export default function NotFound() {
  const t = useTranslations("Status");
  const locale = useLocale();
  return (
    <>
      <SiteHeader />
      <StatusPage title={t("notFoundTitle")} text={t("notFoundText")}>
        <Button href={withLocale("/", locale)}>{t("backHome")}</Button>
        <TextLink href="/explore">{t("explore")}</TextLink>
      </StatusPage>
    </>
  );
}
