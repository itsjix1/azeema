import { Cake, Camera, Coffee, CookingPot, Flower2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { LocationSearch } from "@/components/location-search";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { CategoryTile } from "@/components/ui/category-tile";
import { withLocale } from "@/lib/paths";

// Matches the seeded category slugs; will come from the database later.
const categories = [
  { slug: "home-cooking", icon: CookingPot },
  { slug: "sweets-cakes", icon: Cake },
  { slug: "decoration", icon: Flower2 },
  { slug: "photography", icon: Camera },
  { slug: "hospitality", icon: Coffee },
] as const;

export default async function HomePage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-14 px-4 py-12 sm:gap-20 sm:py-20">
        <section className="flex flex-col items-center gap-5 text-center">
          <h1 className="font-display text-4xl leading-snug font-bold text-balance sm:text-6xl sm:leading-snug">
            {t("Home.heroTitle")}
          </h1>
          <p className="text-lg text-muted">{t("Site.tagline")}</p>
          <LocationSearch />
        </section>

        <section aria-labelledby="categories" className="flex flex-col gap-6">
          <h2 id="categories" className="font-display text-2xl font-bold sm:text-3xl">
            {t("Home.categoriesTitle")}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {categories.map(({ slug, icon }) => (
              <li key={slug} className="max-sm:last:col-span-2">
                <CategoryTile icon={icon} label={t(`Categories.${slug}`)} />
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="vendor-cta"
          className="flex flex-col items-center gap-4 rounded-2xl bg-blush px-6 py-12 text-center"
        >
          <h2 id="vendor-cta" className="font-display text-2xl font-bold sm:text-3xl">
            {t("Home.vendorTitle")}
          </h2>
          <p className="max-w-prose">{t("Home.vendorText")}</p>
          <Button href={withLocale("/vendor/new", locale)}>{t("Home.listService")}</Button>
        </section>
      </main>
    </>
  );
}
