import { MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { localeDirection, type AppLocale } from "@/i18n/routing";
import { vendorImageUrl } from "@/lib/vendor-images/url";
import { formatMoney, getPriceRange, localize } from "@/lib/vendor/format";
import type { VendorPageData } from "@/lib/vendor/public";
import { Badge } from "../../ui/badge";
import { AreaMap } from "./area-map";
import { ContactButtons } from "./contact-buttons";
import { Gallery } from "./gallery";

/** What the public page of a vendor shows. */
export function VendorDetails({ vendor }: { vendor: VendorPageData }) {
  const t = useTranslations("VendorPage");
  const tListing = useTranslations("Listing");
  const locale = useLocale() as AppLocale;
  const { name, areaLabel: area } = vendor;

  const city = vendor.city?.[locale];
  const place = area && city ? t("place", { area, city }) : (area ?? city);
  const bio = localize(vendor.bio, locale);
  const range = getPriceRange(vendor.priceMin, vendor.priceMax, vendor.currency, locale);

  return (
    <>
      <Gallery
        photos={vendor.images.map((path, index) => ({
          src: vendorImageUrl(path),
          alt: t("photoAlt", { name, number: String(index + 1) }),
        }))}
      />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-display text-3xl leading-snug font-bold wrap-anywhere sm:text-4xl">
            <bdi>{name}</bdi>
          </h1>
          {vendor.isVerified && <Badge>{t("verified")}</Badge>}
        </div>
        {vendor.categories.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {vendor.categories.map((category) => (
              <li key={category.en} className="rounded-full bg-sand px-3 py-1 text-sm font-medium">
                {category[locale]}
              </li>
            ))}
          </ul>
        )}
        {place && (
          <p className="flex items-center gap-1.5 text-muted">
            <MapPin aria-hidden className="size-5 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{place}</span>
          </p>
        )}
        {range && (
          <p className="text-lg font-bold">
            {range.kind === "single" ? range.price : tListing(range.kind, { ...range })}
          </p>
        )}
        {vendor.priceNote && (
          <p className="text-sm wrap-anywhere text-muted">
            <bdi>{vendor.priceNote}</bdi>
          </p>
        )}
      </section>

      <ContactButtons vendorId={vendor.id} vendorName={name} instagram={vendor.instagram} />

      {bio && (
        <section className="flex flex-col gap-3">
          <h2 className="flex flex-wrap items-baseline gap-x-3 font-display text-2xl font-bold">
            {t("about")}
            {bio.isFallback && (
              <span className="font-body text-sm font-normal text-muted">
                {t(bio.locale === "ar" ? "arabicOnly" : "englishOnly")}
              </span>
            )}
          </h2>
          <p
            lang={bio.locale}
            dir={localeDirection[bio.locale]}
            className="wrap-anywhere whitespace-pre-line"
          >
            {bio.text}
          </p>
        </section>
      )}

      {vendor.packages.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold">{t("packages")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {vendor.packages.map((item) => {
              const title = localize(item.title, locale);
              return (
                <li
                  key={item.id}
                  className="flex min-w-0 flex-col gap-1 rounded-2xl border border-line p-5"
                >
                  <h3 className="text-lg font-bold wrap-anywhere">
                    <bdi lang={title?.locale}>{title?.text}</bdi>
                  </h3>
                  <p className="font-medium text-cocoa">
                    {item.price === null
                      ? tListing("onRequest")
                      : formatMoney(item.price, vendor.currency, locale)}
                  </p>
                  {item.description && (
                    <p dir="auto" className="wrap-anywhere whitespace-pre-line text-muted">
                      {item.description}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold">{t("area")}</h2>
        <AreaMap vendorId={vendor.id} />
      </section>
    </>
  );
}
