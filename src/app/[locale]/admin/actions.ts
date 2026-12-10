"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import {
  citySchema,
  listItemSchema,
  noteSchema,
  rateSchema,
  reasonSchema,
  resolutions,
  taxonKinds,
  type Resolution,
  type TaxonKind,
} from "@/lib/admin/validation";
import { allVendorsTag, taxonomyTag, vendorTag } from "@/lib/cache-tags";
import { formatPoint } from "@/lib/geo";
import { asUser, type Supabase } from "@/lib/supabase/as-user";

// next-intl cannot tell the locale inside a Server Action, so errors are
// returned as keys to translate.
export type AdminError =
  | "signedOut"
  | "notAllowed"
  | "invalid"
  | "notFound"
  | "lastAdmin"
  | "alreadyResolved"
  | "slugTaken"
  | "generic";
export type AdminResult = { error: AdminError | null };

// Error codes of the database. Those with PT are from the admin migration.
const knownErrors: Record<string, AdminError> = {
  PT404: "notFound",
  PT409: "lastAdmin",
  PT410: "alreadyResolved",
  "23505": "slugTaken",
  "23514": "invalid",
};

/**
 * Runs an action for an admin. The database checks again that it is one, for
 * each statement.
 */
async function asAdmin(
  run: (supabase: Supabase, userId: string) => Promise<AdminResult>,
): Promise<AdminResult> {
  return asUser<AdminResult>(async (supabase, userId) => {
    const { data } = await supabase.rpc("is_admin").throwOnError();
    if (data !== true) return { error: "notAllowed" };
    try {
      return await run(supabase, userId);
    } catch (error) {
      const known = knownErrors[(error as { code?: string } | null)?.code ?? ""];
      if (known) return { error: known };
      throw error;
    }
  });
}

const isId = (value: unknown): value is string => z.guid().safeParse(value).success;

// The search is not cached. All else the public sees is marked as outdated
// below, which also refreshes the page the action was called from.

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------
async function updateVendor(vendorId: string, changes: object): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    if (!isId(vendorId)) return { error: "invalid" };
    const { data } = await supabase
      .from("vendors")
      .update(changes)
      .eq("id", vendorId)
      .select("slug")
      .maybeSingle<{ slug: string }>()
      .throwOnError();
    if (!data) return { error: "notFound" };
    updateTag(vendorTag(data.slug));
    return { error: null };
  });
}

export async function verifyVendor(vendorId: string) {
  return updateVendor(vendorId, { is_verified: true });
}

export async function unverifyVendor(vendorId: string) {
  return updateVendor(vendorId, { is_verified: false });
}

export async function suspendVendor(vendorId: string, reason: string): Promise<AdminResult> {
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) return { error: "invalid" };
  return updateVendor(vendorId, { is_suspended: true, suspended_reason: parsed.data });
}

export async function unsuspendVendor(vendorId: string) {
  return updateVendor(vendorId, { is_suspended: false });
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

/** Resolves a report, along with the other open ones on the same target. */
export async function resolveReport(
  reportId: string,
  resolution: Resolution,
  note: string,
): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    const parsed = noteSchema.safeParse(note);
    if (!isId(reportId) || !resolutions.includes(resolution) || !parsed.success) {
      return { error: "invalid" };
    }
    const { data: slug } = await supabase
      .rpc("resolve_report", {
        report_id: reportId,
        action: resolution,
        note: parsed.data || null,
      })
      .throwOnError();
    if (resolution === "dismissed") refresh();
    else if (resolution === "user_banned") updateTag(allVendorsTag);
    else if (slug) updateTag(vendorTag(slug as string));
    return { error: null };
  });
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
async function updateUser(
  supabase: Supabase,
  userId: string,
  changes: object,
): Promise<AdminResult> {
  const { data } = await supabase
    .from("profiles")
    .update(changes)
    .eq("id", userId)
    .select("id")
    .throwOnError();
  return { error: data.length > 0 ? null : "notFound" };
}

/** A ban hides the user's listings, and their reviews on any other. */
async function setBan(
  userId: string,
  ban: { is_banned: boolean; banned_reason?: string },
): Promise<AdminResult> {
  return asAdmin(async (supabase, adminId) => {
    if (!isId(userId) || userId === adminId) return { error: "invalid" };
    const result = await updateUser(supabase, userId, ban);
    if (!result.error) updateTag(allVendorsTag);
    return result;
  });
}

export async function banUser(userId: string, reason: string): Promise<AdminResult> {
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) return { error: "invalid" };
  return setBan(userId, { is_banned: true, banned_reason: parsed.data });
}

export async function unbanUser(userId: string) {
  return setBan(userId, { is_banned: false });
}

export async function promoteUser(userId: string): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    if (!isId(userId)) return { error: "invalid" };
    const result = await updateUser(supabase, userId, { role: "admin" });
    if (!result.error) refresh();
    return result;
  });
}

export async function demoteUser(userId: string): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    if (!isId(userId)) return { error: "invalid" };
    const { data: vendors } = await supabase
      .from("vendors")
      .select("id")
      .eq("owner_id", userId)
      .limit(1)
      .throwOnError();
    const role = vendors.length > 0 ? "vendor" : "customer";
    const result = await updateUser(supabase, userId, { role });
    if (!result.error) refresh();
    return result;
  });
}

// ---------------------------------------------------------------------------
// Categories, event types and cities
// ---------------------------------------------------------------------------

/** Changes the one with the given id, or else adds one. */
export async function saveTaxon(
  kind: TaxonKind,
  id: string | null,
  input: unknown,
): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    if (!taxonKinds.includes(kind) || (id !== null && !isId(id))) return { error: "invalid" };
    const row: Record<string, string | number | boolean> | undefined =
      kind === "cities" ? toCityRow(input) : toListItemRow(input);
    if (!row) return { error: "invalid" };

    if (id === null) {
      await supabase.from(kind).insert(row).throwOnError();
    } else {
      const { data } = await supabase
        .from(kind)
        .update(row)
        .eq("id", id)
        .select("id")
        .throwOnError();
      if (data.length === 0) return { error: "notFound" };
    }
    updateTag(taxonomyTag);
    return { error: null };
  });
}

function toListItemRow(input: unknown) {
  const { data } = listItemSchema.safeParse(input);
  return (
    data && {
      name_ar: data.nameAr,
      name_en: data.nameEn,
      slug: data.slug,
      sort_order: data.sortOrder,
      is_active: data.isActive,
    }
  );
}

function toCityRow(input: unknown) {
  const { data } = citySchema.safeParse(input);
  return (
    data && {
      name_ar: data.nameAr,
      name_en: data.nameEn,
      slug: data.slug,
      country_code: data.countryCode,
      location: formatPoint(data),
    }
  );
}

// ---------------------------------------------------------------------------
// Exchange rates
// ---------------------------------------------------------------------------
export async function saveRate(currency: string, input: string): Promise<AdminResult> {
  return asAdmin(async (supabase) => {
    const parsed = rateSchema.safeParse(input);
    if (!/^[A-Z]{3}$/.test(currency) || !parsed.success) return { error: "invalid" };
    const { data } = await supabase
      .from("exchange_rates")
      .update({ iqd_per_unit: parsed.data })
      .eq("currency", currency)
      .select("currency")
      .throwOnError();
    if (data.length === 0) return { error: "notFound" };
    refresh();
    return { error: null };
  });
}
