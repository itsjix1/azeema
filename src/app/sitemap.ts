import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { routing } from "@/i18n/routing";
import { getCategories, getCities } from "@/lib/explore/data";
import { explorePath } from "@/lib/explore/query";
import { withLocale } from "@/lib/paths";
import { siteUrl } from "@/lib/site-url";
import { getPublicVendorPages } from "@/lib/vendor/public";

const toUrl = (path: string, locale: string) => new URL(withLocale(path, locale), siteUrl).href;

/** A page in every language, each of which says where the others are. */
function inEveryLanguage(path: string, lastModified?: string): MetadataRoute.Sitemap {
  const languages = {
    ...Object.fromEntries(routing.locales.map((locale) => [locale, toUrl(path, locale)])),
    "x-default": toUrl(path, routing.defaultLocale),
  };
  return routing.locales.map((locale) => ({
    url: toUrl(path, locale),
    ...(lastModified && { lastModified }),
    alternates: { languages },
  }));
}

/** Fails if the database does: search engines then keep the last one they read. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // no database is needed to build the site
  const [cities, categories, vendors] = await Promise.all([
    getCities(),
    getCategories(),
    getPublicVendorPages(),
  ]);
  const paths = [
    "/",
    "/privacy",
    "/terms",
    ...cities.flatMap(({ slug }) => [
      explorePath({ kind: "city", slug }),
      ...categories.map((category) => explorePath({ kind: "city", slug }, category.slug)),
    ]),
  ];
  return [
    ...paths.flatMap((path) => inEveryLanguage(path)),
    ...vendors.flatMap(({ slug, updatedAt }) => inEveryLanguage(`/vendors/${slug}`, updatedAt)),
  ];
}
