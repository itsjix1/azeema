"use server";

import { revalidateTag, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { vendorTag } from "@/lib/cache-tags";
import { formatPoint } from "@/lib/geo";
import { withLocale } from "@/lib/paths";
import { replySchema } from "@/lib/reviews/validation";
import { asUser, type Supabase } from "@/lib/supabase/as-user";
import { deleteOwnListing } from "@/lib/vendor/delete";
import { findOwnVendorId, loadOwnVendor } from "@/lib/vendor/load";
import {
  listingSchema,
  sectionSchemas,
  type Listing,
  type Section,
} from "@/lib/vendor/validation";

// next-intl cannot tell the locale inside a Server Action, so errors are
// returned as keys to translate.
export type ListingError =
  | "signedOut"
  | "notAllowed"
  | "alreadyListed"
  | "notFound"
  | "reviewNotFound"
  | "incomplete"
  | "invalid"
  | "generic";

export type SaveResult = { error: ListingError | null };
export type CreateResult = { error: null; vendorId: string } | { error: ListingError };

// In the wizard, none of these actions may refresh the page before the listing
// is published. That would lead to the dashboard, as it does anyone who already
// has a vendor.

type CachedVendor = { slug: string; is_active: boolean };

/** Makes a change show on the public page at once. */
function refreshPublicPage({ slug, is_active }: CachedVendor) {
  // updateTag() also refreshes the page the action was called from. A hidden
  // listing is not cached, so it needs no more than the tag marked as stale.
  if (is_active) updateTag(vendorTag(slug));
  else revalidateTag(vendorTag(slug), "max");
}

/** Creates the user's vendor, hidden until it is published. */
export async function createListing(input: unknown): Promise<CreateResult> {
  return asUser<CreateResult>(async (supabase, userId) => {
    const parsed = listingSchema.safeParse(input);
    if (!parsed.success) return { error: "invalid" };
    const listing = parsed.data;

    let vendorId = await findOwnVendorId(userId);
    if (vendorId) {
      // The contact details are written last: a vendor without them is left
      // over from an attempt that failed halfway, which this one completes.
      const { data } = await supabase
        .from("vendor_contacts")
        .select("vendor_id")
        .eq("vendor_id", vendorId)
        .maybeSingle()
        .throwOnError();
      if (data) return { error: "alreadyListed" };
      await supabase
        .from("vendors")
        .update({ ...vendorColumns(listing), is_active: false })
        .eq("id", vendorId)
        .throwOnError();
    } else {
      const { data } = await supabase
        .from("vendors")
        .insert({ ...vendorColumns(listing), owner_id: userId, is_active: false })
        .select("id")
        .single()
        .throwOnError();
      vendorId = data.id as string;
    }

    await saveCategories(supabase, vendorId, listing.basics);
    await savePackages(supabase, vendorId, listing.prices);
    await saveContacts(supabase, vendorId, listing.contact);
    return { error: null, vendorId };
  });
}

/** Saves one section of the user's existing vendor. */
export async function saveSection(section: Section, input: unknown): Promise<SaveResult> {
  return asUser<SaveResult>(async (supabase, userId) => {
    if (!Object.hasOwn(sectionSchemas, section)) return { error: "invalid" };
    const parsed = listingSchema.partial().safeParse({ [section]: input });
    if (!parsed.success || !parsed.data[section]) return { error: "invalid" };
    const listing = parsed.data;

    const vendorId = await findOwnVendorId(userId);
    if (!vendorId) return { error: "notFound" };

    const { data: vendor } = await supabase
      .from("vendors")
      .update(vendorColumns(listing))
      .eq("id", vendorId)
      .select("slug, is_active")
      .single<CachedVendor>()
      .throwOnError();
    try {
      if (listing.basics) await saveCategories(supabase, vendorId, listing.basics);
      if (listing.prices) await savePackages(supabase, vendorId, listing.prices);
      if (listing.contact) await saveContacts(supabase, vendorId, listing.contact);
    } finally {
      // Even a failure halfway has changed something.
      refreshPublicPage(vendor);
    }
    return { error: null };
  });
}

/** Publishes or pauses the user's vendor. */
export async function setListingActive(active: boolean): Promise<SaveResult> {
  return asUser<SaveResult>(async (supabase, userId) => {
    if (typeof active !== "boolean") return { error: "invalid" };
    const vendor = await loadOwnVendor(userId);
    if (!vendor) return { error: "notFound" };
    if (active && !listingSchema.safeParse(vendor.values).success) return { error: "incomplete" };

    await supabase
      .from("vendors")
      .update({ is_active: active })
      .eq("id", vendor.id)
      .throwOnError();
    // Pausing has to take effect at once too.
    updateTag(vendorTag(vendor.slug));
    return { error: null };
  });
}

export type DeletionResult = {
  error: "blocked" | "notFound" | "notConfirmed" | "signedOut" | "notAllowed" | "generic";
};

/** Deletes the user's vendor and its photos. Returns only if that failed. */
export async function deleteListing(
  locale: string,
  _previous: unknown,
  formData: FormData,
): Promise<DeletionResult> {
  if (formData.get("confirm") !== "on") return { error: "notConfirmed" };

  const { error } = await asUser<{ error: DeletionResult["error"] | null }>(
    async (supabase, userId) => {
      const vendorId = await findOwnVendorId(userId);
      if (!vendorId) return { error: "notFound" };
      return { error: await deleteOwnListing(supabase, vendorId) };
    },
  );
  if (error) return { error };

  const language = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  redirect(withLocale("/account?listing=deleted", language));
}

/** To be called after photos have changed, which browsers do without the server. */
export async function photosChanged(): Promise<SaveResult> {
  return asUser<SaveResult>(async (supabase, userId) => {
    const vendorId = await findOwnVendorId(userId);
    if (!vendorId) return { error: "notFound" };
    const { data: vendor } = await supabase
      .from("vendors")
      .select("slug, is_active")
      .eq("id", vendorId)
      .single<CachedVendor>()
      .throwOnError();
    refreshPublicPage(vendor);
    return { error: null };
  });
}

/** Replies to a review of the user's vendor, or changes the reply. */
export async function replyToReview(reviewId: string, input: unknown): Promise<SaveResult> {
  return asUser<SaveResult>(async (supabase, userId) => {
    const parsed = replySchema.safeParse(input);
    if (!parsed.success || typeof reviewId !== "string") return { error: "invalid" };

    const vendorId = await findOwnVendorId(userId);
    if (!vendorId) return { error: "notFound" };
    const { data: vendor } = await supabase
      .from("vendors")
      .select("slug, is_active")
      .eq("id", vendorId)
      .single<CachedVendor>()
      .throwOnError();
    const { data: changed } = await supabase
      .from("reviews")
      .update({ vendor_reply: parsed.data })
      .eq("id", reviewId)
      .eq("vendor_id", vendorId)
      .select("id")
      .throwOnError();
    // Deleted by its author in the meantime, for example.
    if (changed.length === 0) return { error: "reviewNotFound" };
    refreshPublicPage(vendor);
    return { error: null };
  });
}

/** The columns of the vendors table for the given sections. */
function vendorColumns({ basics, location, contact, prices }: Partial<Listing>) {
  return {
    ...(basics && {
      business_name: basics.businessName,
      bio_ar: basics.bioAr || null,
      bio_en: basics.bioEn || null,
    }),
    ...(location && {
      city_id: location.cityId,
      area_label: location.areaLabel || null,
      location: formatPoint(location.location),
      service_radius_km: location.radiusKm,
    }),
    ...(contact && { instagram: contact.instagram }),
    ...(prices && {
      currency: prices.currency,
      price_min: prices.priceMin,
      price_max: prices.priceMax,
      price_note: prices.priceNote || null,
    }),
  };
}

async function saveContacts(supabase: Supabase, vendorId: string, contact: Listing["contact"]) {
  await supabase
    .from("vendor_contacts")
    .upsert({ vendor_id: vendorId, phone: contact.phone, whatsapp: contact.whatsapp })
    .throwOnError();
}

// Both below add before they remove, so a failure in between loses nothing and
// saving again completes the change.

async function saveCategories(supabase: Supabase, vendorId: string, basics: Listing["basics"]) {
  const ids = [...new Set(basics.categoryIds)];
  await supabase
    .from("vendor_categories")
    .upsert(
      ids.map((id) => ({ vendor_id: vendorId, category_id: id })),
      { ignoreDuplicates: true },
    )
    .throwOnError();
  await supabase
    .from("vendor_categories")
    .delete()
    .eq("vendor_id", vendorId)
    .not("category_id", "in", `(${ids.join(",")})`)
    .throwOnError();
}

async function savePackages(supabase: Supabase, vendorId: string, prices: Listing["prices"]) {
  // The ids come from the browser. Row level security refuses the id of a
  // package that belongs to another vendor.
  const rows = prices.packages.map((item, index) => ({
    id: item.id,
    vendor_id: vendorId,
    title_ar: item.titleAr || null,
    title_en: item.titleEn || null,
    price: item.price,
    description: item.description || null,
    sort_order: index,
  }));
  if (rows.length > 0) await supabase.from("vendor_packages").upsert(rows).throwOnError();

  let removal = supabase.from("vendor_packages").delete().eq("vendor_id", vendorId);
  if (rows.length > 0) removal = removal.not("id", "in", `(${rows.map(({ id }) => id).join(",")})`);
  await removal.throwOnError();
}
