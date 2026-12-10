import { getLocale } from "next-intl/server";
import { parsePoint } from "@/lib/geo";
import { createClient } from "@/lib/supabase/server";
import { emptyListing, splitE164, type Coordinates, type ListingValues } from "./validation";

/** What the forms offer to choose from, named in the current language. */
export type Lookups = {
  categories: { id: string; name: string }[];
  cities: ({ id: string; name: string } & Coordinates)[];
};

export type OwnVendor = {
  id: string;
  slug: string;
  isActive: boolean;
  isSuspended: boolean;
  suspendedReason: string | null;
  values: ListingValues;
  /** Storage paths in order. */
  images: string[];
};

export type Ban = { isBanned: boolean; reason: string | null };

// Every function below throws if the database cannot be read: that must not
// be mistaken for a user without a vendor.

export async function loadLookups(): Promise<Lookups> {
  const [supabase, locale] = await Promise.all([createClient(), getLocale()]);
  const [categories, cities] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name_ar, name_en")
      // Admins can also read the inactive ones.
      .eq("is_active", true)
      .order("sort_order")
      .throwOnError(),
    supabase.from("cities").select("id, name_ar, name_en, location").throwOnError(),
  ]);
  const nameOf = (row: { name_ar: string; name_en: string }) =>
    locale === "ar" ? row.name_ar : row.name_en;

  return {
    categories: categories.data.map((row) => ({ id: row.id, name: nameOf(row) })),
    cities: cities.data
      .map((row) => ({ id: row.id, name: nameOf(row), ...parsePoint(row.location) }))
      .sort((a, b) => a.name.localeCompare(b.name, locale)),
  };
}

export async function loadBan(userId: string): Promise<Ban> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("is_banned, banned_reason")
    .eq("id", userId)
    .maybeSingle()
    .throwOnError();
  return { isBanned: data?.is_banned ?? false, reason: data?.banned_reason ?? null };
}

/** The id of the user's vendor. The oldest, should there be several. */
export async function findOwnVendorId(userId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("vendors")
    .select("id")
    .eq("owner_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle()
    .throwOnError();
  return data?.id ?? null;
}

export async function loadOwnVendor(userId: string): Promise<OwnVendor | null> {
  const id = await findOwnVendorId(userId);
  if (!id) return null;

  const supabase = await createClient();
  const [vendor, categories, contacts, packages, images, location] = await Promise.all([
    supabase
      .from("vendors")
      .select(
        "id, slug, business_name, bio_ar, bio_en, city_id, area_label, service_radius_km, price_min, price_max, currency, price_note, instagram, is_active, is_suspended, suspended_reason",
      )
      .eq("id", id)
      .maybeSingle()
      .throwOnError(),
    supabase.from("vendor_categories").select("category_id").eq("vendor_id", id).throwOnError(),
    supabase
      .from("vendor_contacts")
      .select("phone, whatsapp")
      .eq("vendor_id", id)
      .maybeSingle()
      .throwOnError(),
    supabase
      .from("vendor_packages")
      .select("id, title_ar, title_en, price, description")
      .eq("vendor_id", id)
      // Packages have no order of their own.
      .order("price", { nullsFirst: false })
      .order("id")
      .throwOnError(),
    supabase
      .from("vendor_images")
      .select("storage_path")
      .eq("vendor_id", id)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase.rpc("get_vendor_location", { vendor_id: id }).throwOnError(),
  ]);

  const row = vendor.data;
  if (!row) return null;

  const { phone = null, whatsapp = null } = contacts.data ?? {};
  const [countryCode, phoneNumber] = splitE164(phone ?? "");
  const [whatsappCountryCode, whatsappNumber] = splitE164(whatsapp ?? "");
  // With no contact details yet, "same as phone" is preselected as in a new listing.
  const whatsappSame = phone === null || whatsapp === phone;

  return {
    id: row.id,
    slug: row.slug,
    isActive: row.is_active,
    isSuspended: row.is_suspended,
    suspendedReason: row.suspended_reason,
    images: images.data.map((image) => image.storage_path),
    values: {
      basics: {
        businessName: row.business_name,
        categoryIds: categories.data.map((category) => category.category_id),
        bioAr: row.bio_ar ?? "",
        bioEn: row.bio_en ?? "",
      },
      location: {
        cityId: row.city_id ?? "",
        areaLabel: row.area_label ?? "",
        location: (location.data as Coordinates[] | null)?.[0] ?? null,
        radiusKm: Number(row.service_radius_km),
      },
      contact: {
        ...emptyListing.contact,
        countryCode,
        phone: phoneNumber,
        whatsappSame,
        ...(!whatsappSame && { whatsappCountryCode, whatsapp: whatsappNumber }),
        instagram: row.instagram ?? "",
      },
      prices: {
        currency: row.currency,
        priceMin: row.price_min?.toString() ?? "",
        priceMax: row.price_max?.toString() ?? "",
        priceNote: row.price_note ?? "",
        packages: packages.data.map((item) => ({
          id: item.id,
          titleAr: item.title_ar,
          titleEn: item.title_en,
          onRequest: item.price === null,
          price: item.price?.toString() ?? "",
          description: item.description ?? "",
        })),
      },
    },
  };
}
