import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { CityLink } from "@/components/explore/city-link";
import { LocationSearch } from "@/components/location-search";
import type { AppLocale } from "@/i18n/routing";
import { getAlternates } from "@/lib/alternates";
import { getCategories, getCities } from "@/lib/explore/data";

type Props = PageProps<"/[locale]/explore">;

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("Explore"), getLocale()]);
  return {
    title: t("meta.title", { title: t("chooseCityTitle") }),
    description: t("chooseCityText"),
    alternates: getAlternates("/explore", locale),
  };
}

/** For visitors who have not chosen a place yet. */
export default async function ExplorePage({ searchParams }: Props) {
  const t = await getTranslations("Explore");
  return (
    <>
      <h1 className="font-display text-3xl leading-snug font-bold sm:text-4xl">
        {t("chooseCityTitle")}
      </h1>
      <p>{t("chooseCityText")}</p>
      <Suspense fallback={<div className="min-h-screen" />}>
        <Cities searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Cities({ searchParams }: Pick<Props, "searchParams">) {
  const query = await searchParams;
  const locale = (await getLocale()) as AppLocale;
  const [cities, categories] = await Promise.all([getCities(), getCategories()]);
  const category = categories.find(({ slug }) => slug === query.category)?.slug ?? null;

  return (
    <>
      <LocationSearch cities={cities} place={null} results={{ category }} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {[...cities]
          .sort((a, b) => a[locale].localeCompare(b[locale], locale))
          .map((city) => (
            <li key={city.slug}>
              <CityLink slug={city.slug} name={city[locale]} category={category} />
            </li>
          ))}
      </ul>
    </>
  );
}
