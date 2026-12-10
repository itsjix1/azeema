import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getAlternates } from "@/lib/alternates";
import { getCategories, getCities } from "@/lib/explore/data";
import { explorePath, parseFilters, type Place, type SearchParams } from "@/lib/explore/query";
import { withLocale } from "@/lib/paths";
import { shareImage } from "@/lib/share-image";
import { ExploreView, getExploreTitle } from "./explore-view";

// The results in a city: one page for all the categories, and one for each.

type Params = Promise<{ city: string; category?: string }>;
type Props = { params: Params; searchParams: Promise<SearchParams> };

/** The city and category in the address, or null if there are none like that. */
async function load(params: Params) {
  const { city: citySlug, category: categorySlug } = await params;
  const [cities, categories] = await Promise.all([getCities(), getCategories()]);
  const city = cities.find(({ slug }) => slug === citySlug);
  const category = categories.find(({ slug }) => slug === categorySlug) ?? null;
  if (!city || (categorySlug !== undefined && !category)) return null;
  const place: Place = { kind: "city", slug: city.slug };
  return { city, category, cities, categories, place };
}

export async function getCityMetadata(params: Params): Promise<Metadata> {
  const found = await load(params);
  if (!found) return { robots: { index: false } };

  const t = await getTranslations("Explore.meta");
  const locale = (await getLocale()) as AppLocale;
  const city = found.city[locale];
  const category = found.category?.[locale] ?? null;
  const title = t("title", { title: await getExploreTitle(city, category) });
  const description = category
    ? t("categoryDescription", { category, city })
    : t("cityDescription", { city });
  // Without the filters: they are variations of the same page.
  const path = explorePath(found.place, found.category?.slug);
  return {
    title,
    description,
    alternates: getAlternates(path, locale),
    openGraph: {
      type: "website",
      title,
      description,
      url: withLocale(path, locale),
      locale,
      images: [shareImage],
    },
  };
}

export function CityPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <City {...props} />
    </Suspense>
  );
}

async function City({ params, searchParams }: Props) {
  const found = await load(params);
  if (!found) notFound();

  const locale = (await getLocale()) as AppLocale;
  const { city, category, cities, categories, place } = found;
  return (
    <ExploreView
      title={await getExploreTitle(city[locale], category?.[locale] ?? null)}
      place={place}
      category={category?.slug ?? null}
      filters={parseFilters(await searchParams)}
      cities={cities}
      categories={categories}
    />
  );
}
