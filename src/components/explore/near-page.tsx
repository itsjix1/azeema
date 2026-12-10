import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getCategories, getCities } from "@/lib/explore/data";
import { parseCoordinates, parseFilters, type SearchParams } from "@/lib/explore/query";
import { LocationSearch } from "../location-search";
import { ExploreView, getExploreTitle } from "./explore-view";

// The results around the visitor, whose coordinates are in the query string.

type Params = Promise<{ locale: string; category?: string }>;
type Props = { params: Params; searchParams: Promise<SearchParams> };

/** Not for search engines: the page depends on where the visitor is. */
export async function getNearMetadata(): Promise<Metadata> {
  const t = await getTranslations("Explore.meta");
  return {
    title: t("title", { title: await getExploreTitle(null, null) }),
    robots: { index: false },
    // Other sites need not know where the visitor is.
    referrer: "same-origin",
  };
}

export function NearPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <Near {...props} />
    </Suspense>
  );
}

async function Near({ params, searchParams }: Props) {
  const [{ category: categorySlug }, query] = await Promise.all([params, searchParams]);
  const [cities, categories] = await Promise.all([getCities(), getCategories()]);
  const category = categories.find(({ slug }) => slug === categorySlug) ?? null;
  if (categorySlug !== undefined && !category) notFound();

  const locale = (await getLocale()) as AppLocale;
  const title = await getExploreTitle(null, category?.[locale] ?? null);
  const point = parseCoordinates(query.lat, query.lng);
  if (!point) {
    const t = await getTranslations("Explore");
    return (
      <>
        <h1 className="font-display text-3xl leading-snug font-bold sm:text-4xl">{title}</h1>
        <p>{t("nearNoLocation")}</p>
        <LocationSearch
          cities={cities}
          place={null}
          results={{ category: category?.slug ?? null }}
        />
      </>
    );
  }
  return (
    <ExploreView
      title={title}
      place={{ kind: "near", ...point }}
      category={category?.slug ?? null}
      filters={parseFilters(query)}
      cities={cities}
      categories={categories}
    />
  );
}
