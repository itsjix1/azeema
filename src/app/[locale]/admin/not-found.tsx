import { useTranslations } from "next-intl";
import { SiteHeader } from "@/components/site-header";
import { TextLink } from "@/components/ui/text-link";

export default function AdminNotFound() {
  const t = useTranslations("Admin");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-bold">{t("notFoundTitle")}</h1>
        <p>{t("notFoundText")}</p>
        <TextLink href="/">{t("backHome")}</TextLink>
      </main>
    </>
  );
}
