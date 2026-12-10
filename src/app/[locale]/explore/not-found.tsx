import { useTranslations } from "next-intl";
import { TextLink } from "@/components/ui/text-link";

export default function ExploreNotFound() {
  const t = useTranslations("Explore");
  return (
    <div className="flex flex-col items-center gap-4 py-14 text-center">
      <h1 className="font-display text-3xl font-bold">{t("notFoundTitle")}</h1>
      <p>{t("notFoundText")}</p>
      <TextLink href="/explore">{t("chooseCityTitle")}</TextLink>
    </div>
  );
}
