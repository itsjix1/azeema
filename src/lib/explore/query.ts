// What to search for: where, and with which filters. No imports from this
// project, so that tests/explore-query.test.mjs can load this file as it is.

/** Where to search. Points are rounded, see roundCoordinates(). */
export type Place = { kind: "city"; slug: string } | ({ kind: "near" } & Point);
export type Point = { lat: number; lng: number };

export type Filters = {
  sort: "distance" | "price" | "rating";
  verifiedOnly: boolean;
  /** Only those rated at least 4 stars. */
  topRated: boolean;
  /** In Iraqi dinars. */
  maxBudget: number | null;
  radiusKm: number;
  /** All the pages up to this one are shown. */
  page: number;
};

export const sorts: Filters["sort"][] = ["distance", "price", "rating"];
/** Beyond the first, vendors show up even if they do not serve the place. */
export const radiusSteps = [50, 100, 200];
export const pageSize = 20;
const maxPage = 25; // search_vendors() returns no more than this
const maxBudget = 1_000_000_000;

export const defaultFilters: Filters = {
  sort: "distance",
  verifiedOnly: false,
  topRated: false,
  maxBudget: null,
  radiusKm: radiusSteps[0],
  page: 1,
};

export const isSlug = (value: string) => /^[a-z0-9-]{1,60}$/.test(value);

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/**
 * To 0.01 degrees, about 1 km: enough for a search, and too little to tell
 * where someone lives. The coordinates end up in addresses and in a cookie.
 */
export function roundCoordinates({ lat, lng }: Point): Point {
  const round = (degrees: number) => Math.round(degrees * 100) / 100;
  return { lat: round(lat), lng: round(lng) };
}

/** Rounded coordinates, or null if they are not valid. */
export function parseCoordinates(lat: unknown, lng: unknown): Point | null {
  const [latitude, longitude] = [lat, lng].map((value) =>
    typeof value === "string" && /^-?\d{1,3}(\.\d{1,20})?$/.test(value) ? Number(value) : NaN,
  );
  // Also false for NaN.
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return roundCoordinates({ lat: latitude, lng: longitude });
}

export const placeCookie = "azeema-place";

export function formatPlaceCookie(place: Place) {
  return place.kind === "city" ? place.slug : `near_${place.lat}_${place.lng}`;
}

export function parsePlaceCookie(value: string | undefined): Place | null {
  if (!value) return null;
  const [prefix, lat, lng] = value.split("_");
  if (prefix === "near" && lat) {
    const point = parseCoordinates(lat, lng);
    return point && { kind: "near", ...point };
  }
  return isSlug(value) ? { kind: "city", slug: value } : null;
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

/** The path of the results, without its locale. With no place, where to choose one. */
export function explorePath(
  place: Place | null,
  category: string | null = null,
  filters: Partial<Filters> = {},
) {
  const query = new URLSearchParams();
  let path = "/explore";
  if (!place) {
    if (category) query.set("category", category);
  } else {
    path += place.kind === "city" ? `/${place.slug}` : "/near-me";
    if (category) path += `/${category}`;
    if (place.kind === "near") {
      query.set("lat", String(place.lat));
      query.set("lng", String(place.lng));
    }
    const { sort, verifiedOnly, topRated, maxBudget, radiusKm, page } = {
      ...defaultFilters,
      ...filters,
    };
    if (sort !== defaultFilters.sort) query.set("sort", sort);
    if (verifiedOnly) query.set("verified", "1");
    if (topRated) query.set("rating", "4");
    if (maxBudget !== null) query.set("budget", String(maxBudget));
    if (radiusKm !== defaultFilters.radiusKm) query.set("radius", String(radiusKm));
    if (page > 1) query.set("page", String(page));
  }
  return query.size > 0 ? `${path}?${query}` : path;
}

export type SearchParams = Record<string, string | string[] | undefined>;

/** Anything that is not valid is ignored. */
export function parseFilters(params: SearchParams): Filters {
  const radiusKm = Number(params.radius);
  const page = Number(params.page);
  return {
    sort: sorts.find((sort) => sort === params.sort) ?? defaultFilters.sort,
    verifiedOnly: params.verified === "1",
    topRated: params.rating === "4",
    maxBudget: parseBudget(params.budget),
    radiusKm: radiusSteps.includes(radiusKm) ? radiusKm : defaultFilters.radiusKm,
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, maxPage) : 1,
  };
}

/** An amount as people type it: with separators, or in Arabic digits. */
export function parseBudget(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const digits = value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s,٬،]/g, "");
  if (!/^\d{1,15}$/.test(digits)) return null;
  const amount = Number(digits);
  return amount > 0 ? Math.min(amount, maxBudget) : null;
}

/** Whether the visitor narrowed the results down. */
export const hasFilters = ({ verifiedOnly, topRated, maxBudget }: Filters) =>
  verifiedOnly || topRated || maxBudget !== null;

/** The next larger radius, or null. */
export const widerRadius = (radiusKm: number) =>
  radiusSteps.find((step) => step > radiusKm) ?? null;

/** Whether there can be a page after this one. */
export const hasNextPage = (page: number, resultCount: number) =>
  page < maxPage && resultCount > page * pageSize;

/** The arguments of search_vendors(), which asks for one result more than is shown. */
export function toSearchArguments(place: Place, category: string | null, filters: Filters) {
  return {
    ...(place.kind === "city" ? { city_slug: place.slug } : { lat: place.lat, lng: place.lng }),
    category_slug: category,
    radius_km: filters.radiusKm,
    include_out_of_range: filters.radiusKm > defaultFilters.radiusKm,
    verified_only: filters.verifiedOnly,
    max_budget_iqd: filters.maxBudget,
    min_rating: filters.topRated ? 4 : null,
    sort_by: filters.sort,
    max_results: filters.page * pageSize + 1,
  };
}

// ---------------------------------------------------------------------------
// Finding a city by name
// ---------------------------------------------------------------------------

/** Without what people leave out or spell in different ways. */
function simplify(text: string) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯـً-ٰٟ]/g, "") // accents, hamzas, vowel marks
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/ة/g, "ه")
    .replace(/[\s'’-]+/g, "")
    .replace(/^ال/, "")
    .replace(/^al/, "");
}

/** Whether what was typed is part of one of the names. */
export function matchesCity(typed: string, names: { ar: string; en: string }) {
  const text = simplify(typed);
  return [names.ar, names.en].some((name) => simplify(name).includes(text));
}
