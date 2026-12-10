import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { searchVendors } from "@/lib/explore/data";
import {
  defaultFilters,
  explorePath,
  hasFilters,
  widerRadius,
  type Filters,
  type Place,
} from "@/lib/explore/query";
import { withLocale } from "@/lib/paths";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { TextLink } from "../ui/text-link";
import { VendorCard } from "./vendor-card";

type ResultsProps = { place: Place; category: string | null; filters: Filters };

export async function Results({ place, category, filters }: ResultsProps) {
  const [t, locale, found] = await Promise.all([
    getTranslations("Explore"),
    getLocale(),
    searchVendors(place, category, filters),
  ]);
  if (!found) return <Notice tone="error">{t("error")}</Notice>;

  const pathWith = (changes: Partial<Filters>) =>
    explorePath(place, category, { ...filters, page: 1, ...changes });
  const wider = widerRadius(filters.radiusKm);

  return (
    <section className="flex flex-col gap-5">
      {filters.radiusKm > defaultFilters.radiusKm && (
        <p className="flex flex-wrap items-center gap-x-3 text-muted">
          {t("within", { km: String(filters.radiusKm) })}
          <TextLink href={pathWith({ radiusKm: defaultFilters.radiusKm })} scroll={false}>
            {t("resetRadius")}
          </TextLink>
        </p>
      )}

      {found.vendors.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.vendors.map((vendor) => (
            <li key={vendor.slug} className="min-w-0">
              <VendorCard vendor={vendor} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-blush px-6 py-10 text-center">
          <p className="text-lg font-bold">{t("empty")}</p>
          <p>
            {t("emptyQuestion")}{" "}
            <a
              href={withLocale("/vendor/new", locale)}
              className="font-medium text-cocoa underline underline-offset-4 hover:text-cocoa-dark"
            >
              {t("listNow")}
            </a>
          </p>
          {hasFilters(filters) && (
            <TextLink
              href={pathWith({ verifiedOnly: false, topRated: false, maxBudget: null })}
              scroll={false}
            >
              {t("clearFilters")}
            </TextLink>
          )}
          {wider !== null && (
            <Button
              href={withLocale(pathWith({ radiusKm: wider }), locale)}
              variant="secondary"
              rel="nofollow"
            >
              {t("wider")}
            </Button>
          )}
        </div>
      )}

      {found.hasMore && (
        <Link
          href={pathWith({ page: filters.page + 1 })}
          scroll={false}
          prefetch={false}
          rel="nofollow"
          className="inline-flex min-h-11 items-center justify-center self-center rounded-full border border-cocoa px-6 font-medium text-cocoa hover:bg-sand"
        >
          {t("loadMore")}
        </Link>
      )}
    </section>
  );
}
