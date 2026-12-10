// What admins enter. The database enforces much of it too. No imports from
// this project, so that tests/admin-validation.test.mjs can load this file as
// it is.
import { z } from "zod";

export const maxReasonLength = 500;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Shown to whoever is suspended or banned. */
export const reasonSchema = text(1, maxReasonLength);
export const noteSchema = text(0, maxReasonLength);

export const resolutions = [
  "dismissed",
  "review_deleted",
  "vendor_suspended",
  "user_banned",
] as const;
export type Resolution = (typeof resolutions)[number];

/** A number as people type it: with thousands separators, or in Arabic digits. */
export function parseNumber(value: string): number | null {
  const digits = value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[‎‏؜‪-‮⁦-⁩]/g, "")
    .replace(/٫/g, ".")
    .replace(/[\s,٬،]/g, "");
  return /^-?\d{1,15}(\.\d{1,15})?$/.test(digits) ? Number(digits) : null;
}

const number = (min: number, max: number) =>
  z.string().transform((value, context) => {
    const result = parseNumber(value);
    if (result !== null && result >= min && result <= max) return result;
    context.addIssue({ code: "custom", message: "invalid" });
    return z.NEVER;
  });

/** Dinars for one unit of another currency. */
export const rateSchema = number(0.0001, 100_000_000);

// ---------------------------------------------------------------------------
// Categories, event types and cities
// ---------------------------------------------------------------------------
export const taxonKinds = ["categories", "event_types", "cities"] as const;
export type TaxonKind = (typeof taxonKinds)[number];

/** What the form holds, whatever the kind. */
export type TaxonValues = {
  nameAr: string;
  nameEn: string;
  slug: string;
  sortOrder: string;
  isActive: boolean;
  countryCode: string;
  lat: string;
  lng: string;
};
export type TaxonField = keyof TaxonValues;

export const emptyTaxon: TaxonValues = {
  nameAr: "",
  nameEn: "",
  slug: "",
  sortOrder: "0",
  isActive: true,
  countryCode: "IQ",
  lat: "",
  lng: "",
};

const slug = text(1, 60).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const names = { nameAr: text(1, 80), nameEn: text(1, 80) };

export const listItemSchema = z.object({
  ...names,
  slug,
  sortOrder: number(0, 9999).refine(Number.isInteger),
  isActive: z.boolean(),
});
export const citySchema = z.object({
  ...names,
  // These are the addresses of other pages.
  slug: slug.refine((value) => value !== "near-me" && value !== "not-found"),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  lat: number(-90, 90),
  lng: number(-180, 180),
});

/** The fields that are not valid. */
export function invalidTaxonFields(kind: TaxonKind, values: unknown): TaxonField[] {
  const result = (kind === "cities" ? citySchema : listItemSchema).safeParse(values);
  if (result.success) return [];
  return [...new Set(result.error.issues.map(({ path }) => path[0] as TaxonField))];
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------
type SearchParams = Record<string, string | string[] | undefined>;

export const adminPageSize = 20;
export const vendorFilters = ["unverified", "suspended", "paused"] as const;
export const userFilters = ["admins", "banned"] as const;

/** The query of a list. Anything that is not valid is ignored. */
export function parseListQuery<Filter extends string>(
  params: SearchParams,
  filters: readonly Filter[] = [],
) {
  const page = Number(params.page);
  return {
    search: typeof params.q === "string" ? params.q.trim().slice(0, 100) : "",
    filter: filters.find((filter) => filter === params.filter) ?? null,
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 1000) : 1,
  };
}
