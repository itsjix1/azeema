import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { Named } from "@/lib/explore/data";
import { explorePath, type Filters, type Place } from "@/lib/explore/query";
import { LocationSearch } from "../location-search";
import { FilterForm } from "./filter-form";
import { Results } from "./results";

type ExploreViewProps = {
  title: string;
  place: Place;
  category: string | null;
  filters: Filters;
  cities: Named[];
  categories: Named[];
};

/** A search and its results. */
export async function ExploreView(props: ExploreViewProps) {
  const { title, place, category, filters, cities, categories } = props;
  const t = await getTranslations("Explore");
  const locale = (await getLocale()) as AppLocale;

  return (
    <>
      <h1 className="font-display text-3xl leading-snug font-bold sm:text-4xl">{title}</h1>
      <LocationSearch cities={cities} place={place} results={{ category }} />
      <nav aria-label={t("categories")}>
        <ul className="flex flex-wrap gap-2">
          {[null, ...categories].map((item) => {
            const slug = item?.slug ?? null;
            return (
              <li key={slug}>
                <Link
                  href={explorePath(place, slug, { ...filters, page: 1 })}
                  prefetch={false}
                  aria-current={slug === category ? "page" : undefined}
                  className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 hover:bg-sand aria-[current=page]:border-cocoa aria-[current=page]:bg-cocoa aria-[current=page]:text-cream"
                >
                  {item ? item[locale] : t("allCategories")}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <FilterForm place={place} category={category} filters={filters} />
      <Suspense fallback={<div className="min-h-screen" />}>
        <Results place={place} category={category} filters={filters} />
      </Suspense>
    </>
  );
}

/** The title of the results in a city, or else near the visitor. */
export async function getExploreTitle(city: string | null, category: string | null) {
  const t = await getTranslations("Explore");
  if (city) return category ? t("categoryTitle", { category, city }) : t("cityTitle", { city });
  return category ? t("categoryNearTitle", { category }) : t("nearTitle");
}
