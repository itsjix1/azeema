import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Reviews } from "@/components/reviews/reviews";
import { VendorReport } from "@/components/reviews/vendor-report";
import { TextLink } from "@/components/ui/text-link";
import { VendorDetails } from "@/components/vendor/page/vendor-details";
import type { AppLocale } from "@/i18n/routing";
import { getAlternates } from "@/lib/alternates";
import { governorates } from "@/lib/governorates";
import { withLocale } from "@/lib/paths";
import { getVendorRating, type VendorRating } from "@/lib/reviews/data";
import { shareImage } from "@/lib/share-image";
import { siteUrl } from "@/lib/site-url";
import { vendorImageUrl } from "@/lib/vendor-images/url";
import { localize, summarize, toScriptJson } from "@/lib/vendor/format";
import {
  getOwnVendorPage,
  getPublicVendor,
  isOwnHiddenVendor,
  type VendorPageData,
} from "@/lib/vendor/public";

type Props = PageProps<"/[locale]/vendors/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vendor = await getPublicVendor(slug);
  if (!vendor) return { robots: { index: false } };

  const locale = (await getLocale()) as AppLocale;
  const path = `/vendors/${slug}`;
  const title = await getTitle(vendor, locale);
  const description = await getDescription(vendor, locale);
  const images = vendor.images.length > 0 ? [vendorImageUrl(vendor.images[0])] : [shareImage];
  return {
    title,
    description,
    alternates: getAlternates(path, locale),
    openGraph: { type: "website", title, description, url: withLocale(path, locale), locale, images },
  };
}

async function getTitle(vendor: VendorPageData, locale: AppLocale) {
  const t = await getTranslations("VendorPage.meta");
  const { name } = vendor;
  const category = vendor.categories[0]?.[locale];
  const city = vendor.city?.[locale];
  if (category && city) return t("title", { name, category, city });
  if (category) return t("titleNoCity", { name, category });
  if (city) return t("titleNoCategory", { name, city });
  return t("titleNameOnly", { name });
}

async function getDescription(vendor: VendorPageData, locale: AppLocale) {
  const bio = localize(vendor.bio, locale);
  if (bio) return summarize(bio.text);
  const t = await getTranslations("VendorPage.meta");
  return t("description", { name: vendor.name });
}

export default function VendorPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:py-10">
      <Suspense>
        <NotPublishedBanner params={params} />
      </Suspense>
      <Suspense fallback={<div className="min-h-screen" />}>
        <Vendor params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Vendor({ params, searchParams }: Props) {
  const { slug } = await params;
  const publicVendor = await getPublicVendor(slug);
  const vendor = publicVendor ?? (await getOwnVendorPage(slug));
  if (!vendor) notFound();

  return (
    <>
      <VendorDetails vendor={vendor} />
      {publicVendor && (
        <>
          <Suspense fallback={<div className="min-h-96" />}>
            <Reviews vendor={publicVendor} searchParams={searchParams} />
          </Suspense>
          <Suspense>
            <VendorReport vendorId={publicVendor.id} />
          </Suspense>
          <StructuredData vendor={publicVendor} />
        </>
      )}
    </>
  );
}

/** Tells owners that nobody else can see the page. */
async function NotPublishedBanner({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  if (!(await isOwnHiddenVendor(slug))) return null;

  const t = await getTranslations("VendorPage");
  return (
    <div role="status" className="rounded-xl bg-danger-bg px-4 py-3">
      <p className="font-bold text-danger">{t("notPublished")}</p>
      <p>{t("notPublishedText")}</p>
      <TextLink href="/dashboard">{t("goToDashboard")}</TextLink>
    </div>
  );
}

/** For search engines. Must not contain a place within the city, coordinates or a phone number. */
async function StructuredData({ vendor }: { vendor: VendorPageData }) {
  const locale = (await getLocale()) as AppLocale;
  const path = withLocale(`/vendors/${vendor.slug}`, locale);
  const rating = await getVendorRating(vendor).catch((error): VendorRating | null => {
    console.error("The rating could not be loaded", error);
    return null;
  });
  const data = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: vendor.name,
    description: await getDescription(vendor, locale),
    url: new URL(path, siteUrl).href,
    ...(vendor.images.length > 0 && { image: vendor.images.map(vendorImageUrl) }),
    ...(vendor.city && {
      address: {
        "@type": "PostalAddress",
        addressLocality: vendor.city[locale],
        // Not known for cities that admins have added.
        addressRegion: governorates[vendor.city.slug]?.[locale],
        addressCountry: vendor.city.countryCode,
      },
      areaServed: { "@type": "City", name: vendor.city[locale] },
    }),
    // Google allows this because the reviews are written by users of this
    // site, which the reviewed businesses do not control, and are on the page.
    // https://developers.google.com/search/docs/appearance/structured-data/review-snippet
    ...(rating && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: rating.average,
        reviewCount: rating.count,
        bestRating: 5,
        worstRating: 1,
      },
    }),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: toScriptJson(data) }}
    />
  );
}
