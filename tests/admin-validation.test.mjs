// What admins enter, and the addresses of their lists.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  emptyTaxon,
  invalidTaxonFields,
  noteSchema,
  parseListQuery,
  parseNumber,
  rateSchema,
  reasonSchema,
} from "../src/lib/admin/validation.ts";

test("numbers", () => {
  for (const [typed, expected] of [
    ["1310", 1310],
    ["1,310.5", 1310.5],
    ["١٣١٠", 1310],
    ["١٬٣١٠٫٥", 1310.5],
    ["-33.3", -33.3],
    ["", null],
    ["abc", null],
    ["1e5", null],
    ["1.2.3", null],
  ]) {
    assert.equal(parseNumber(typed), expected, typed);
  }
});

test("exchange rates are positive", () => {
  assert.equal(rateSchema.parse("1,450"), 1450);
  for (const value of ["0", "-1", "", "x", "999999999999"]) {
    assert.ok(!rateSchema.safeParse(value).success, value);
  }
});

test("a reason is required, a note is not", () => {
  assert.equal(reasonSchema.parse("  Spam "), "Spam");
  assert.ok(!reasonSchema.safeParse("  ").success);
  assert.equal(noteSchema.parse("  "), "");
  for (const schema of [reasonSchema, noteSchema]) {
    assert.ok(schema.safeParse("a".repeat(500)).success);
    assert.ok(!schema.safeParse("a".repeat(501)).success);
  }
});

const category = { ...emptyTaxon, nameAr: "خيم", nameEn: "Tents", slug: "tents" };
const city = { ...category, lat: "33.3", lng: "44.4" };

test("categories", () => {
  assert.deepEqual(invalidTaxonFields("categories", category), []);
  assert.deepEqual(invalidTaxonFields("event_types", emptyTaxon), ["nameAr", "nameEn", "slug"]);
  for (const slug of ["Tents", "my tents", "-tents", "a--b", "خيم", "a".repeat(61)]) {
    assert.deepEqual(invalidTaxonFields("categories", { ...category, slug }), ["slug"], slug);
  }
  for (const sortOrder of ["", "-1", "1.5", "10000"]) {
    assert.deepEqual(invalidTaxonFields("categories", { ...category, sortOrder }), ["sortOrder"]);
  }
});

test("cities", () => {
  assert.deepEqual(invalidTaxonFields("cities", city), []);
  assert.deepEqual(invalidTaxonFields("cities", { ...city, countryCode: "iq" }), []);
  for (const [field, value] of [
    ["slug", "near-me"],
    ["slug", "not-found"],
    ["countryCode", "IRQ"],
    ["lat", "91"],
    ["lng", "-181"],
    ["lat", ""],
  ]) {
    assert.deepEqual(invalidTaxonFields("cities", { ...city, [field]: value }), [field]);
  }
});

test("the query of a list", () => {
  assert.deepEqual(parseListQuery({ q: " cake ", filter: "a", page: "3" }, ["a"]), {
    search: "cake",
    filter: "a",
    page: 3,
  });
  const nothing = { search: "", filter: null, page: 1 };
  assert.deepEqual(parseListQuery({}), nothing);
  assert.deepEqual(parseListQuery({ q: ["a"], filter: "b", page: "-1" }, ["a"]), nothing);
});
