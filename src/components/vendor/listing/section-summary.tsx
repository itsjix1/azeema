import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lookups } from "@/lib/vendor/load";
import { sectionSchemas, toAmount, type ListingValues, type Section } from "@/lib/vendor/validation";

type SectionSummaryProps = { section: Section; values: ListingValues; lookups: Lookups };

/** What has been entered in a section, for reading only. */
export function SectionSummary({ section, values, lookups }: SectionSummaryProps) {
  return (
    <dl className="flex flex-col gap-3">
      {section === "basics" && <Basics values={values.basics} lookups={lookups} />}
      {section === "location" && <Location values={values.location} lookups={lookups} />}
      {section === "contact" && <Contact values={values.contact} />}
      {section === "prices" && <Prices values={values.prices} />}
    </dl>
  );
}

type ValuesProps<S extends Section> = { values: ListingValues[S] };

/** Says "not added" when there is nothing to show. */
function Item({ label, children }: { label: string; children?: ReactNode }) {
  const t = useTranslations("Listing");
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="wrap-anywhere whitespace-pre-line">{children || t("notAdded")}</dd>
    </div>
  );
}

function Basics({ values, lookups }: ValuesProps<"basics"> & { lookups: Lookups }) {
  const t = useTranslations("Listing");
  const categories = lookups.categories.filter(({ id }) => values.categoryIds.includes(id));
  return (
    <>
      <Item label={t("businessName")}>
        <bdi>{values.businessName}</bdi>
      </Item>
      <Item label={t("categories")}>{categories.map(({ name }) => name).join(" · ")}</Item>
      {values.bioAr && (
        <Item label={t("bioAr")}>
          <span lang="ar" dir="rtl" className="block">
            {values.bioAr}
          </span>
        </Item>
      )}
      {values.bioEn && (
        <Item label={t("bioEn")}>
          <span lang="en" dir="ltr" className="block">
            {values.bioEn}
          </span>
        </Item>
      )}
    </>
  );
}

function Location({ values, lookups }: ValuesProps<"location"> & { lookups: Lookups }) {
  const t = useTranslations("Listing");
  return (
    <>
      <Item label={t("city")}>{lookups.cities.find(({ id }) => id === values.cityId)?.name}</Item>
      <Item label={t("areaLabel")}>{values.areaLabel && <bdi>{values.areaLabel}</bdi>}</Item>
      <Item label={t("map.label")}>{values.location && t("map.placed")}</Item>
      <Item label={t("radius")}>{t("radiusValue", { km: String(values.radiusKm) })}</Item>
    </>
  );
}

function Contact({ values }: ValuesProps<"contact">) {
  const t = useTranslations("Listing");
  // Shown as they are saved.
  const contact = sectionSchemas.contact.safeParse(values).data;
  return (
    <>
      <Item label={t("phone")}>{contact && <bdi dir="ltr">{contact.phone}</bdi>}</Item>
      <Item label={t("whatsapp")}>
        {contact?.whatsapp && <bdi dir="ltr">{contact.whatsapp}</bdi>}
      </Item>
      <Item label={t("instagram")}>
        {contact?.instagram && <bdi dir="ltr">@{contact.instagram}</bdi>}
      </Item>
    </>
  );
}

function Prices({ values }: ValuesProps<"prices">) {
  const t = useTranslations("Listing");
  const format = useFormatter();
  const price = (value: string) => {
    const amount = toAmount(value);
    return amount === null ? null : `${format.number(amount, "integer")} ${values.currency}`;
  };
  const min = price(values.priceMin);
  const max = price(values.priceMax);
  let range: string | null = null;
  if (min && max) range = min === max ? min : t("priceRange", { min, max });
  else if (min) range = t("priceFrom", { min });
  else if (max) range = t("priceUpTo", { max });

  return (
    <>
      <Item label={t("prices")}>{range}</Item>
      <Item label={t("priceNote")}>{values.priceNote && <bdi>{values.priceNote}</bdi>}</Item>
      <Item label={t("packages")}>
        {values.packages.length > 0 && (
          <ul className="flex flex-col gap-3">
            {values.packages.map((item) => (
              <li key={item.id}>
                <p className="font-medium">
                  <bdi>{item.titleAr}</bdi>
                  {item.titleAr && item.titleEn && " / "}
                  <bdi>{item.titleEn}</bdi>
                </p>
                <p>{item.onRequest ? t("onRequest") : price(item.price)}</p>
                {item.description && (
                  <p dir="auto" className="text-sm text-muted">
                    {item.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Item>
    </>
  );
}
