import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";

export default async function HomePage() {
  const t = await getTranslations("Site");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex justify-end p-4">
        <Suspense>
          <LanguageSwitcher />
        </Suspense>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-5xl font-bold">{t("name")}</h1>
        <p className="text-lg">{t("tagline")}</p>
      </main>
    </div>
  );
}
