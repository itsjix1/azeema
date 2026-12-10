import { ImageIcon, MapPin } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { SearchResult } from "@/lib/explore/data";
import { vendorImageUrl } from "@/lib/vendor-images/url";
import { getPriceRange } from "@/lib/vendor/format";
import { Badge } from "../ui/badge";
import { Rating } from "../ui/rating";

/** A search result. All of it is a link to the page of the vendor. */
export function VendorCard({ vendor }: { vendor: SearchResult }) {
  const t = useTranslations("Explore");
  const tPage = useTranslations("VendorPage");
  const tListing = useTranslations("Listing");
  const tReviews = useTranslations("Reviews");
  const format = useFormatter();
  const locale = useLocale() as AppLocale;

  const { business_name: name, area_label: area } = vendor;
  const city = locale === "ar" ? vendor.city_name_ar : vendor.city_name_en;
  const place = area && city ? tPage("place", { area, city }) : (area ?? city);
  const range = getPriceRange(vendor.price_min, vendor.price_max, vendor.currency, locale);
  // Locations are approximate, so nothing can be said to be 0 km away.
  const km = String(Math.max(vendor.distance_km, 0.5));

  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-line focus-within:border-cocoa hover:border-cocoa">
      <div className="relative aspect-4/3 w-full bg-blush">
        {vendor.first_image ? (
          <Image
            src={vendorImageUrl(vendor.first_image)}
            alt=""
            fill
            unoptimized
            loading="lazy"
            className="object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center">
            <ImageIcon aria-hidden strokeWidth={1.5} className="size-10 text-cocoa" />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg font-bold wrap-anywhere">
            <Link
              href={`/vendors/${vendor.slug}`}
              prefetch={false}
              className="after:absolute after:inset-0"
            >
              <bdi>{name}</bdi>
            </Link>
          </h2>
          {vendor.is_verified && <Badge>{tPage("verified")}</Badge>}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          {vendor.rating === null ? (
            <span className="font-medium text-cocoa">{t("new")}</span>
          ) : (
            <>
              <Rating value={vendor.rating} />
              <span className="text-muted">
                {tReviews("count", {
                  count: vendor.review_count,
                  number: format.number(vendor.review_count, "integer"),
                })}
              </span>
            </>
          )}
        </p>
        <p className="flex items-start gap-1.5 text-sm text-muted">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">
            <bdi>{t("distance", { km })}</bdi>
            {place && (
              <>
                {" · "}
                <bdi>{place}</bdi>
              </>
            )}
          </span>
        </p>
        {range && (
          <p className="font-medium">
            {range.kind === "single" ? range.price : tListing(range.kind, { ...range })}
          </p>
        )}
        {!vendor.is_in_range && <p className="text-sm text-muted">{t("outOfRange")}</p>}
      </div>
    </article>
  );
}
