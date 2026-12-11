import { useTranslations } from "next-intl";
import { StatusPage } from "@/components/status-page";
import { TextLink } from "@/components/ui/text-link";

export default function VendorNotFound() {
  const t = useTranslations("VendorPage");
  return (
    <StatusPage title={t("notFoundTitle")} text={t("notFoundText")}>
      <TextLink href="/">{t("backHome")}</TextLink>
    </StatusPage>
  );
}
