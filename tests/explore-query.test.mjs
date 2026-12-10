// How a search becomes an address, and the arguments of the database's search.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultFilters,
  explorePath,
  formatPlaceCookie,
  hasFilters,
  hasNextPage,
  matchesCity,
  parseBudget,
  parseCoordinates,
  parseFilters,
  parsePlaceCookie,
  roundCoordinates,
  toSearchArguments,
  widerRadius,
} from "../src/lib/explore/query.ts";

const basra = { kind: "city", slug: "basra" };
const near = { kind: "near", lat: 30.51, lng: 47.8 };

// ---------------------------------------------------------------------------
for (const [place, category, filters, expected] of [
  [null, null, {}, "/explore"],
  [null, "decoration", {}, "/explore?category=decoration"],
  [basra, null, {}, "/explore/basra"],
  [basra, "decoration", {}, "/explore/basra/decoration"],
  [basra, "decoration", defaultFilters, "/explore/basra/decoration"],
  [near, null, {}, "/explore/near-me?lat=30.51&lng=47.8"],
  [near, "decoration", {}, "/explore/near-me/decoration?lat=30.51&lng=47.8"],
  [
    basra,
    null,
    { sort: "price", verifiedOnly: true, maxBudget: 5000, radiusKm: 100, page: 2 },
    "/explore/basra?sort=price&verified=1&budget=5000&radius=100&page=2",
  ],
  [basra, null, { sort: "rating", topRated: true }, "/explore/basra?sort=rating&rating=4"],
  [near, null, { page: 2 }, "/explore/near-me?lat=30.51&lng=47.8&page=2"],
]) {
  test(`path: ${expected}`, () => assert.equal(explorePath(place, category, filters), expected));
}

test("filters survive being put in an address", () => {
  const filters = {
    sort: "rating",
    verifiedOnly: true,
    topRated: true,
    maxBudget: 5000,
    radiusKm: 200,
    page: 3,
  };
  const { searchParams } = new URL(explorePath(basra, null, filters), "http://localhost");
  assert.deepEqual(parseFilters(Object.fromEntries(searchParams)), filters);
});

test("filters that are not valid are ignored", () => {
  assert.deepEqual(parseFilters({}), defaultFilters);
  const wrong = { sort: "name", verified: "yes", rating: "5", budget: "-1", radius: "99999", page: "1.5" };
  assert.deepEqual(parseFilters(wrong), defaultFilters);
  const repeated = { sort: ["price", "price"], verified: ["1", "1"], budget: ["1"], page: ["x"] };
  assert.deepEqual(parseFilters(repeated), defaultFilters);
  for (const page of ["0", "-3", "NaN", ""]) assert.equal(parseFilters({ page }).page, 1);
  assert.equal(parseFilters({ page: "1000000" }).page, 25);
});

for (const [value, expected] of [
  ["250000", 250000],
  ["250,000", 250000],
  [" 250 000 ", 250000],
  ["٢٥٠٬٠٠٠", 250000],
  ["۲۵۰", 250],
  ["999999999999", 1_000_000_000],
  ["0", null],
  ["", null],
  ["12.5", null],
  ["abc", null],
  [undefined, null],
]) {
  test(`budget: ${value}`, () => assert.equal(parseBudget(value), expected));
}

// ---------------------------------------------------------------------------
test("coordinates are rounded to about a kilometer", () => {
  assert.deepEqual(roundCoordinates({ lat: 30.512345, lng: 47.787654 }), { lat: 30.51, lng: 47.79 });
  assert.deepEqual(parseCoordinates("30.512345", "47.787654"), { lat: 30.51, lng: 47.79 });
});

for (const [lat, lng] of [
  ["91", "0"],
  ["0", "181"],
  ["", ""],
  ["NaN", "1"],
  ["1e1", "1"],
  ["1", undefined],
  [["1", "2"], "1"],
]) {
  test(`coordinates: ${JSON.stringify([lat, lng])} are not valid`, () =>
    assert.equal(parseCoordinates(lat, lng), null));
}

test("cookie: places survive it", () => {
  for (const place of [basra, near, { kind: "near", lat: -1.5, lng: -70 }]) {
    const value = formatPlaceCookie(place);
    assert.match(value, /^[\w.-]+$/);
    assert.deepEqual(parsePlaceCookie(value), place);
  }
});

test("cookie: anything else is ignored", () => {
  for (const value of [undefined, "", "../admin", "near_x_y", "near_1", "near_91_0", "BASRA"]) {
    assert.equal(parsePlaceCookie(value), null);
  }
});

// ---------------------------------------------------------------------------
test("search: a city", () => {
  assert.deepEqual(toSearchArguments(basra, "decoration", defaultFilters), {
    city_slug: "basra",
    category_slug: "decoration",
    radius_km: 50,
    include_out_of_range: false,
    verified_only: false,
    max_budget_iqd: null,
    min_rating: null,
    sort_by: "distance",
    max_results: 21,
  });
});

test("search: around a point, with filters", () => {
  const filters = {
    sort: "price",
    verifiedOnly: true,
    topRated: true,
    maxBudget: 5000,
    radiusKm: 100,
    page: 2,
  };
  assert.deepEqual(toSearchArguments(near, null, filters), {
    lat: 30.51,
    lng: 47.8,
    category_slug: null,
    radius_km: 100,
    include_out_of_range: true,
    verified_only: true,
    max_budget_iqd: 5000,
    min_rating: 4,
    sort_by: "price",
    max_results: 41,
  });
});

test("search: wider areas", () => {
  assert.equal(widerRadius(50), 100);
  assert.equal(widerRadius(100), 200);
  assert.equal(widerRadius(200), null);
});

test("search: more pages", () => {
  assert.equal(hasNextPage(1, 20), false);
  assert.equal(hasNextPage(1, 21), true);
  assert.equal(hasNextPage(2, 40), false);
  assert.equal(hasNextPage(25, 501), false);
});

test("search: what counts as a filter", () => {
  assert.equal(hasFilters(defaultFilters), false);
  assert.equal(hasFilters({ ...defaultFilters, sort: "price", radiusKm: 100 }), false);
  assert.equal(hasFilters({ ...defaultFilters, verifiedOnly: true }), true);
  assert.equal(hasFilters({ ...defaultFilters, topRated: true }), true);
  assert.equal(hasFilters({ ...defaultFilters, maxBudget: 1 }), true);
});

// ---------------------------------------------------------------------------
for (const [typed, ar, en] of [
  ["nas", "الناصرية", "Nasiriyah"],
  ["ناصر", "الناصرية", "Nasiriyah"],
  ["الناصريه", "الناصرية", "Nasiriyah"],
  ["اربيل", "أربيل", "Erbil"],
  ["ERBIL", "أربيل", "Erbil"],
  ["al kut", "الكوت", "Kut"],
  ["كربلا", "كربلاء", "Karbala"],
]) {
  test(`city: ${typed} finds ${en}`, () => assert.ok(matchesCity(typed, { ar, en })));
}
test("city: others are not found", () => {
  assert.ok(!matchesCity("basra", { ar: "بغداد", en: "Baghdad" }));
  assert.ok(!matchesCity("بصرة", { ar: "بغداد", en: "Baghdad" }));
});
