import { cacheLife, cacheTag } from "next/cache";
import { allVendorsTag, taxonomyTag, vendorTag } from "@/lib/cache-tags";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient, getUserId } from "@/lib/supabase/server";
import type { Bilingual } from "./format";

type Supabase = Pick<Awaited<ReturnType<typeof createClient>>, "from">;

/**
 * What the public page shows. Phone numbers and coordinates are not part of
 * it: the browser asks for them when they are needed.
 */
export type VendorPageData = {
  id: string;
  slug: string;
  name: string;
  isVerified: boolean;
  bio: Bilingual;
  categories: { ar: string; en: string }[];
  city: { slug: string; ar: string; en: string; countryCode: string } | null;
  areaLabel: string | null;
  currency: string;
  priceMin: number | null;
  priceMax: number | null;
  priceNote: string | null;
  instagram: string | null;
  packages: {
    id: string;
    title: Bilingual;
    /** Null means on request. */
    price: number | null;
    description: string | null;
  }[];
  /** Storage paths in order. */
  images: string[];
};

const isSlug = (value: string) => /^[a-z0-9-]{1,60}$/.test(value);

/** A listing that everyone may see, or null. The same for every visitor. */
export async function getPublicVendor(slug: string): Promise<VendorPageData | null> {
  return isSlug(slug) ? getCachedVendor(slug) : null;
}

async function getCachedVendor(slug: string): Promise<VendorPageData | null> {
  "use cache";
  cacheTag(vendorTag(slug), allVendorsTag, taxonomyTag);

  // Without a session, row level security only returns public listings.
  const vendor = await fetchVendor(createPublicClient(), slug);
  // Nothing tells the site about changes made directly in the database, so
  // neither may last long.
  if (vendor) cacheLife("minutes");
  else cacheLife("seconds");
  return vendor;
}

const vendorsPerQuery = 1000; // the most that the API returns

/** Every public listing, for search engines. */
export async function getPublicVendorPages(): Promise<{ slug: string; updatedAt: string }[]> {
  "use cache";
  cacheTag(allVendorsTag);
  cacheLife("minutes");
  const found: { slug: string; updatedAt: string }[] = [];
  for (let start = 0; ; start += vendorsPerQuery) {
    const { data } = await createPublicClient()
      .from("vendors")
      .select("slug, updated_at")
      .order("id")
      .range(start, start + vendorsPerQuery - 1)
      .throwOnError();
    found.push(...data.map(({ slug, updated_at }) => ({ slug, updatedAt: updated_at })));
    if (data.length < vendorsPerQuery) return found;
  }
}

/** The listing with this slug if it belongs to the signed-in user, public or not. */
export async function getOwnVendorPage(slug: string): Promise<VendorPageData | null> {
  const userId = await getUserId();
  if (!userId || !isSlug(slug)) return null;
  return fetchVendor(await createClient(), slug, userId);
}

/** Whether the listing belongs to the signed-in user and is hidden from everyone else. */
export async function isOwnHiddenVendor(slug: string): Promise<boolean> {
  const userId = await getUserId();
  if (!userId || !isSlug(slug)) return false;

  const supabase = await createClient();
  const { data: vendor } = await supabase
    .from("vendors")
    .select("id")
    .eq("slug", slug)
    .eq("owner_id", userId)
    .maybeSingle()
    .throwOnError();
  if (!vendor) return false;
  const { data: isPublic } = await supabase
    .rpc("is_vendor_public", { vendor_id: vendor.id })
    .throwOnError();
  return !isPublic;
}

type Names = { name_ar: string; name_en: string };
type Ordered = { id: string; sort_order: number };
type Row = {
  id: string;
  slug: string;
  business_name: string;
  bio_ar: string | null;
  bio_en: string | null;
  area_label: string | null;
  price_min: number | null;
  price_max: number | null;
  currency: string;
  price_note: string | null;
  instagram: string | null;
  is_verified: boolean;
  cities: (Names & { slug: string; country_code: string }) | null;
  // Null for a category that is no longer active.
  vendor_categories: { categories: (Names & { sort_order: number }) | null }[];
  vendor_images: (Ordered & { storage_path: string })[];
  vendor_packages: (Ordered & {
    title_ar: string | null;
    title_en: string | null;
    price: number | null;
    description: string | null;
  })[];
};

const toNames = (row: Names) => ({ ar: row.name_ar, en: row.name_en });

// The same order as in the dashboard.
const byOrder = (a: Ordered, b: Ordered) =>
  a.sort_order - b.sort_order || (a.id < b.id ? -1 : 1);

async function fetchVendor(
  supabase: Supabase,
  slug: string,
  ownerId?: string,
): Promise<VendorPageData | null> {
  let query = supabase
    .from("vendors")
    .select(
      "id, slug, business_name, bio_ar, bio_en, area_label, price_min, price_max, currency, price_note, instagram, is_verified, cities(slug, name_ar, name_en, country_code), vendor_categories(categories(name_ar, name_en, sort_order)), vendor_images(id, storage_path, sort_order), vendor_packages(id, title_ar, title_en, price, description, sort_order)",
    )
    .eq("slug", slug);
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data: row } = await query.maybeSingle<Row>().throwOnError();
  if (!row) return null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.business_name,
    isVerified: row.is_verified,
    bio: { ar: row.bio_ar, en: row.bio_en },
    categories: row.vendor_categories
      .flatMap(({ categories }) => categories ?? [])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(toNames),
    city: row.cities && {
      ...toNames(row.cities),
      slug: row.cities.slug,
      countryCode: row.cities.country_code,
    },
    areaLabel: row.area_label,
    currency: row.currency,
    priceMin: row.price_min,
    priceMax: row.price_max,
    priceNote: row.price_note,
    instagram: row.instagram,
    packages: row.vendor_packages.sort(byOrder).map((item) => ({
      id: item.id,
      title: { ar: item.title_ar, en: item.title_en },
      price: item.price,
      description: item.description,
    })),
    images: row.vendor_images.sort(byOrder).map((image) => image.storage_path),
  };
}
