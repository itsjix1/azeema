import { cookies } from "next/headers";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { taxonomyTag } from "@/lib/cache-tags";
import { createPublicClient } from "@/lib/supabase/public";
import {
  hasNextPage,
  pageSize,
  parsePlaceCookie,
  placeCookie,
  toSearchArguments,
  type Filters,
  type Place,
} from "./query";

// Unless noted, the functions below throw if the database cannot be read.

export type Named = { slug: string; ar: string; en: string };

type Row = { slug: string; name_ar: string; name_en: string };
const toNamed = ({ slug, name_ar, name_en }: Row): Named => ({ slug, ar: name_ar, en: name_en });

/** Without their coordinates, which only the database needs. */
export async function getCities(): Promise<Named[]> {
  "use cache";
  cacheTag(taxonomyTag);
  cacheLife("minutes");
  const { data } = await createPublicClient()
    .from("cities")
    .select("slug, name_ar, name_en")
    .order("name_en")
    .throwOnError();
  return data.map(toNamed);
}

export async function getCategories(): Promise<Named[]> {
  "use cache";
  cacheTag(taxonomyTag);
  cacheLife("minutes");
  const { data } = await createPublicClient()
    .from("categories")
    .select("slug, name_ar, name_en")
    .eq("is_active", true)
    .order("sort_order")
    .throwOnError();
  return data.map(toNamed);
}

/** The place the visitor chose last, if it still exists. */
export async function getSavedPlace(cities: Named[]): Promise<Place | null> {
  const place = parsePlaceCookie((await cookies()).get(placeCookie)?.value);
  if (place?.kind === "city" && !cities.some(({ slug }) => slug === place.slug)) return null;
  return place;
}

export type SearchResult = {
  slug: string;
  business_name: string;
  is_verified: boolean;
  area_label: string | null;
  city_name_ar: string | null;
  city_name_en: string | null;
  price_min: number | null;
  price_max: number | null;
  currency: string;
  first_image: string | null;
  distance_km: number;
  is_in_range: boolean;
  /** Null without reviews. */
  rating: number | null;
  review_count: number;
};

/**
 * Null if the search failed. Not cached, so that a listing that gets hidden is
 * gone at once.
 */
export async function searchVendors(place: Place, category: string | null, filters: Filters) {
  await connection();
  const { data, error } = await createPublicClient().rpc(
    "search_vendors",
    toSearchArguments(place, category, filters),
  );
  if (error) {
    console.error("The search failed", error);
    return null;
  }
  const results = data as SearchResult[];
  return {
    vendors: results.slice(0, filters.page * pageSize),
    hasMore: hasNextPage(filters.page, results.length),
  };
}
