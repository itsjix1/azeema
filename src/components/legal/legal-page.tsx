import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { AppLocale } from "@/i18n/routing";
import { getAlternates } from "@/lib/alternates";
import { contactEmail } from "@/lib/legal/contact";
import type { LegalDocument } from "@/lib/legal/types";

type Name = "privacy" | "terms"; // also the paths

export async function getLegalMetadata(name: Name, document: LegalDocument): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("Legal"), getLocale()]);
  return {
    title: t("pageTitle", { title: t(name) }),
    description: document[locale as AppLocale].intro,
    alternates: getAlternates(`/${name}`, locale),
  };
}

export async function LegalPage({ name, document }: { name: Name; document: LegalDocument }) {
  const [t, format, locale] = await Promise.all([
    getTranslations("Legal"),
    getFormatter(),
    getLocale(),
  ]);
  const { intro, sections } = document[locale as AppLocale];

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10 leading-relaxed sm:py-16">
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t(name)}</h1>
        <p className="text-sm text-muted">
          {t("updated", { date: format.dateTime(new Date(document.updated), "short") })}
        </p>
        <p>{intro}</p>
      </header>
      {sections.map(({ title, body }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          {body.map((part, index) =>
            typeof part === "string" ? (
              <p key={index}>{part}</p>
            ) : (
              <ul key={index} className="flex list-disc flex-col gap-2 ps-5">
                {part.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-xl font-bold">{t("contactTitle")}</h2>
        <p>
          {t("contactText")}{" "}
          <a
            href={`mailto:${contactEmail}`}
            dir="ltr"
            className="inline-block font-medium text-cocoa underline underline-offset-4"
          >
            {contactEmail}
          </a>
        </p>
      </section>
    </main>
  );
}
