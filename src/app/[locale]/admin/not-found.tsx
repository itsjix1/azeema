import { useTranslations } from "next-intl";
import { SiteHeader } from "@/components/site-header";
import { StatusPage } from "@/components/status-page";
import { TextLink } from "@/components/ui/text-link";

export default function AdminNotFound() {
  const t = useTranslations("Admin");
  return (
    <>
      <SiteHeader />
      <StatusPage title={t("notFoundTitle")} text={t("notFoundText")}>
        <TextLink href="/">{t("backHome")}</TextLink>
      </StatusPage>
    </>
  );
}
