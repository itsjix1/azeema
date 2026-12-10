import { useTranslations } from "next-intl";
import { TextLink } from "@/components/ui/text-link";

export default function VendorNotFound() {
  const t = useTranslations("VendorPage");
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
      <h1 className="font-display text-3xl font-bold">{t("notFoundTitle")}</h1>
      <p>{t("notFoundText")}</p>
      <TextLink href="/">{t("backHome")}</TextLink>
    </main>
  );
}
