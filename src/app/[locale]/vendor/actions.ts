"use server";

import { formatPoint } from "@/lib/geo";
import { createClient, getUserId } from "@/lib/supabase/server";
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
  | "incomplete"
  | "invalid"
  | "generic";

export type SaveResult = { error: ListingError | null };
export type CreateResult = { error: null; vendorId: string } | { error: ListingError };

type Supabase = Awaited<ReturnType<typeof createClient>>;

// None of these actions refreshes the page. In the wizard that would lead to
// the dashboard, as it does anyone who already has a vendor.

/** Runs an action for the signed-in user. */
async function asUser<T>(
  run: (supabase: Supabase, userId: string) => Promise<T>,
): Promise<T | { error: ListingError }> {
  try {
    const userId = await getUserId();
    if (!userId) return { error: "signedOut" };
    return await run(await createClient(), userId);
  } catch (error) {
    // Refused by row level security, for example because the user is banned.
    const isRefused = (error as { code?: string } | null)?.code === "42501";
    if (!isRefused) console.error("A listing could not be saved", error);
    return { error: isRefused ? "notAllowed" : "generic" };
  }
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

    await supabase
      .from("vendors")
      .update(vendorColumns(listing))
      .eq("id", vendorId)
      .throwOnError();
    if (listing.basics) await saveCategories(supabase, vendorId, listing.basics);
    if (listing.prices) await savePackages(supabase, vendorId, listing.prices);
    if (listing.contact) await saveContacts(supabase, vendorId, listing.contact);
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
  const rows = prices.packages.map((item) => ({
    id: item.id,
    vendor_id: vendorId,
    title_ar: item.titleAr,
    title_en: item.titleEn,
    price: item.price,
    description: item.description || null,
  }));
  if (rows.length > 0) await supabase.from("vendor_packages").upsert(rows).throwOnError();

  let removal = supabase.from("vendor_packages").delete().eq("vendor_id", vendorId);
  if (rows.length > 0) removal = removal.not("id", "in", `(${rows.map(({ id }) => id).join(",")})`);
  await removal.throwOnError();
}
