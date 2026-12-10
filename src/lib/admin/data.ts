import { parsePoint } from "@/lib/geo";
import type { ReportReason, ReportTarget } from "@/lib/reviews/validation";
import { createClient } from "@/lib/supabase/server";
import { adminPageSize, emptyTaxon, type TaxonKind, type TaxonValues } from "./validation";

// What the admin panel shows. Everything below throws if the database cannot
// be read, or refuses because the user is not an admin.

/** Calls a function that returns the rows of one page, and one more if there is a next one. */
async function loadPage<Row>(name: string, page: number, args: object = {}) {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc(name, {
      ...args,
      max_results: adminPageSize + 1,
      skip: (page - 1) * adminPageSize,
    })
    .throwOnError();
  const rows = data as Row[];
  return { rows: rows.slice(0, adminPageSize), hasMore: rows.length > adminPageSize };
}

type ListQuery = { search: string; filter: string | null; page: number };

// ---------------------------------------------------------------------------
export type Overview = {
  active_vendors: number;
  hidden_vendors: number;
  suspended_vendors: number;
  unverified_vendors: number;
  open_reports: number;
  new_reviews: number;
  new_users: number;
};

export async function loadOverview(): Promise<Overview> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_overview").throwOnError();
  return (data as Overview[])[0];
}

// ---------------------------------------------------------------------------
export type AdminVendor = {
  id: string;
  slug: string;
  business_name: string;
  owner_name: string | null;
  is_owner_banned: boolean;
  city_name_ar: string | null;
  city_name_en: string | null;
  is_verified: boolean;
  is_active: boolean;
  is_suspended: boolean;
  suspended_reason: string | null;
  created_at: string;
  open_reports: {
    id: string;
    reason: ReportReason;
    details: string | null;
    created_at: string;
  }[];
};

export const loadVendors = ({ search, filter, page }: ListQuery) =>
  loadPage<AdminVendor>("admin_vendors", page, { search, filter_by: filter });

// ---------------------------------------------------------------------------
export type AdminReport = {
  id: string;
  target_type: ReportTarget;
  reason: ReportReason;
  details: string | null;
  created_at: string;
  reporter_name: string | null;
  /** The number of other open reports on the same target. */
  other_reports: number;
  /** The reported vendor, or the one the review is about. */
  vendor: {
    slug: string;
    business_name: string;
    bio_ar: string | null;
    bio_en: string | null;
    is_verified: boolean;
    is_active: boolean;
    is_suspended: boolean;
    is_public: boolean;
  } | null;
  review: { rating: number; comment: string; reply: string | null; created_at: string } | null;
  /** The owner of the vendor, or the author of the review. */
  person: { id: string; name: string | null; is_banned: boolean } | null;
};

export const loadReports = (page: number) => loadPage<AdminReport>("admin_reports", page);

// ---------------------------------------------------------------------------
export type AdminUser = {
  id: string;
  display_name: string | null;
  email: string | null;
  role: "customer" | "vendor" | "admin";
  is_banned: boolean;
  banned_reason: string | null;
  created_at: string;
};

export const loadUsers = ({ search, filter, page }: ListQuery) =>
  loadPage<AdminUser>("admin_users", page, { search, filter_by: filter });

// ---------------------------------------------------------------------------
export type LogEntry = {
  id: number;
  admin_name: string | null;
  action: string;
  target_type: string;
  target_id: string;
  target_label: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export const loadLog = (page: number) => loadPage<LogEntry>("admin_log", page);

// ---------------------------------------------------------------------------
export type ExchangeRate = { currency: string; iqd_per_unit: number; updated_at: string };

export async function loadExchangeRates(): Promise<ExchangeRate[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("exchange_rates")
    .select("currency, iqd_per_unit, updated_at")
    .order("currency", { ascending: false })
    .throwOnError();
  return data;
}

// ---------------------------------------------------------------------------
export type Taxon = { id: string; values: TaxonValues };

export async function loadTaxonomy(): Promise<Record<TaxonKind, Taxon[]>> {
  const supabase = await createClient();
  const listOf = (table: "categories" | "event_types") =>
    supabase
      .from(table)
      .select("id, slug, name_ar, name_en, sort_order, is_active")
      .order("sort_order")
      .order("slug")
      .throwOnError();
  const [categories, eventTypes, cities] = await Promise.all([
    listOf("categories"),
    listOf("event_types"),
    supabase
      .from("cities")
      .select("id, slug, name_ar, name_en, country_code, location")
      .order("slug")
      .throwOnError(),
  ]);

  type Row = { id: string; slug: string; name_ar: string; name_en: string };
  const toTaxon = (row: Row, values: Partial<TaxonValues>): Taxon => ({
    id: row.id,
    values: { ...emptyTaxon, slug: row.slug, nameAr: row.name_ar, nameEn: row.name_en, ...values },
  });
  const toListItem = (row: (typeof categories.data)[number]) =>
    toTaxon(row, { sortOrder: String(row.sort_order), isActive: row.is_active });
  return {
    categories: categories.data.map(toListItem),
    event_types: eventTypes.data.map(toListItem),
    cities: cities.data.map((row) => {
      const { lat, lng } = parsePoint(row.location);
      return toTaxon(row, { countryCode: row.country_code, lat: String(lat), lng: String(lng) });
    }),
  };
}
