// The rules of a vendor's listing, and the translations of their errors.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { formatPoint, parsePoint } from "../src/lib/geo.ts";
import {
  emptyListing,
  fieldErrorKeys,
  getFieldErrors,
  limits,
  listingSchema,
  sectionSchemas,
  splitE164,
  toAmount,
  toE164,
  toInstagramHandle,
} from "../src/lib/vendor/validation.ts";

const id = "22222222-2222-2222-2222-222222222222";
const valid = {
  basics: { businessName: "Um Ali", categoryIds: [id], bioAr: "طبخ", bioEn: "" },
  location: { cityId: id, areaLabel: "", location: { lat: 31.05, lng: 46.25 }, radiusKm: 10 },
  contact: { ...emptyListing.contact, phone: "07701234567" },
  prices: emptyListing.prices,
};
const errorsOf = (section, changes) => getFieldErrors(section, { ...valid[section], ...changes });
const parse = (section, changes) =>
  sectionSchemas[section].parse({ ...valid[section], ...changes });

test("a listing with only what is required is valid", () => {
  assert.ok(listingSchema.safeParse(valid).success);
});

test("an empty listing reports every required field", () => {
  assert.deepEqual(getFieldErrors("basics", emptyListing.basics), {
    businessName: "required",
    categoryIds: "chooseCategory",
    bioAr: "bioRequired",
  });
  assert.deepEqual(getFieldErrors("location", emptyListing.location), {
    cityId: "chooseCity",
    location: "placePin",
  });
  assert.deepEqual(getFieldErrors("contact", emptyListing.contact), { phone: "required" });
  assert.deepEqual(getFieldErrors("prices", emptyListing.prices), {});
});

test("values of the wrong type are refused without a crash", () => {
  for (const section of Object.keys(sectionSchemas)) {
    for (const value of [null, undefined, 1, "x", [], { phone: 1, packages: "x" }]) {
      assert.equal(sectionSchemas[section].safeParse(value).success, false);
    }
  }
});

// ---------------------------------------------------------------------------
for (const [code, number, expected] of [
  ["+964", "7701234567", "+9647701234567"],
  ["+964", "07701234567", "+9647701234567"],
  ["964", "0770 123 4567", "+9647701234567"],
  ["00964", "0770-123-4567", "+9647701234567"],
  ["+964", "(0770) 123.4567", "+9647701234567"],
  ["+964", "٠٧٧٠١٢٣٤٥٦٧", "+9647701234567"],
  ["+٩٦٤", "۰۷۷۰۱۲۳۴۵۶۷", "+9647701234567"],
  ["+964", "‎0770 123 4567‏", "+9647701234567"],
  ["+964", "+9647701234567", "+9647701234567"],
  ["+964", "009647701234567", "+9647701234567"],
  ["+964", "9647701234567", "+9647701234567"],
  ["+964", "+964 0770 123 4567", "+9647701234567"],
  ["+964", "01 234 5678", "+96412345678"],
  ["+964", "+44 20 7946 0958", "+442079460958"],
  ["+1", "415 555 2671", "+14155552671"],
  ["", "+9647701234567", "+9647701234567"],
  ["+964", "", null],
  ["+964", "770123456", null],
  ["+964", "77012345678", null],
  ["+964", "8701234567", null],
  ["+964", "call me", null],
  ["+964", "7701234567x", null],
  ["", "7701234567", null],
  ["+0", "7701234567", null],
  ["+9645", "7701234567", null],
  ["+1", "123", null],
  ["+1", "+1234567890123456", null],
]) {
  test(`phone ${JSON.stringify(code)} ${JSON.stringify(number)} -> ${expected}`, () => {
    assert.equal(toE164(code, number), expected);
  });
}

for (const [number, expected] of [
  ["+9647701234567", ["+964", "7701234567"]],
  ["+14155552671", ["+1", "4155552671"]],
  ["+442079460958", ["+44", "2079460958"]],
  ["+905321234567", ["+90", "5321234567"]],
  ["+971501234567", ["+971", "501234567"]],
  ["+201001234567", ["+20", "1001234567"]],
  ["+212612345678", ["+212", "612345678"]],
  ["", ["+964", ""]],
]) {
  test(`splitting ${JSON.stringify(number)}`, () => {
    assert.deepEqual(splitE164(number), expected);
    if (number) assert.equal(toE164(...expected), number);
  });
}

test("WhatsApp is the phone number when it is the same", () => {
  const { phone, whatsapp } = parse("contact", { whatsapp: "ignored" });
  assert.equal(whatsapp, phone);
});

test("WhatsApp can differ, or be left out", () => {
  const changes = { whatsappSame: false, whatsapp: "07809876543" };
  assert.equal(parse("contact", changes).whatsapp, "+9647809876543");
  assert.equal(parse("contact", { whatsappSame: false }).whatsapp, null);
});

test("errors of the contact details name their field", () => {
  assert.deepEqual(
    errorsOf("contact", {
      phone: "12",
      whatsappSame: false,
      whatsappCountryCode: "x",
      whatsapp: "7701234567",
      instagram: "a b",
    }),
    { phone: "phone", whatsappCountryCode: "countryCode", instagram: "instagram" },
  );
});

for (const [value, expected] of [
  ["azeema.iq", "azeema.iq"],
  ["@Azeema_IQ", "azeema_iq"],
  ["https://www.instagram.com/azeema.iq/?hl=ar", "azeema.iq"],
  ["instagram.com/azeema", "azeema"],
  ["https://www.instagram.com/p/abc/", null],
  ["https://evil.example/azeema", null],
  ["two words", null],
  [".azeema", null],
  ["azeema.", null],
  ["a..b", null],
  ["عزيمة", null],
  ["x".repeat(31), null],
]) {
  test(`Instagram ${value} -> ${expected}`, () => {
    assert.equal(toInstagramHandle(value), expected);
  });
}

// ---------------------------------------------------------------------------
for (const radiusKm of [1, 25, 50]) {
  test(`radius ${radiusKm} is accepted`, () => {
    assert.deepEqual(errorsOf("location", { radiusKm }), {});
  });
}
for (const radiusKm of [0, 51, -1, 1.5, NaN, Infinity, "10", null]) {
  test(`radius ${radiusKm} (${typeof radiusKm}) is refused`, () => {
    assert.deepEqual(errorsOf("location", { radiusKm }), { radiusKm: "radius" });
  });
}

test("a pin outside the world is refused", () => {
  assert.ok("location.lat" in errorsOf("location", { location: { lat: 91, lng: 0 } }));
  assert.ok("location.lng" in errorsOf("location", { location: { lat: 0, lng: 181 } }));
});

for (const [bioAr, bioEn, isValid] of [
  ["نبذة", "", true],
  ["", "About", true],
  ["نبذة", "About", true],
  ["", "", false],
  ["  ", "\n", false],
]) {
  test(`bio ${JSON.stringify([bioAr, bioEn])} is ${isValid ? "accepted" : "refused"}`, () => {
    assert.deepEqual(errorsOf("basics", { bioAr, bioEn }), isValid ? {} : { bioAr: "bioRequired" });
  });
}

test("texts are trimmed, and limited in length", () => {
  assert.equal(parse("basics", { businessName: "  A " }).businessName, "A");
  assert.deepEqual(errorsOf("basics", { businessName: "   " }), { businessName: "required" });
  const businessName = "x".repeat(limits.businessName);
  assert.deepEqual(errorsOf("basics", { businessName }), {});
  assert.deepEqual(errorsOf("basics", { businessName: businessName + "x" }), {
    businessName: "tooLong",
  });
});

// ---------------------------------------------------------------------------
for (const [value, expected] of [
  ["0", 0],
  ["250000", 250000],
  ["250,000", 250000],
  ["250 000", 250000],
  ["٢٥٠٬٠٠٠", 250000],
  ["1000000000", 1000000000],
  ["1000000001", null],
  ["-5", null],
  ["12.5", null],
  ["abc", null],
  ["", null],
]) {
  test(`amount ${JSON.stringify(value)} -> ${expected}`, () => {
    assert.equal(toAmount(value), expected);
  });
}

test("prices can be left out, alone or together", () => {
  assert.equal(parse("prices", {}).priceMin, null);
  assert.equal(parse("prices", { priceMin: "5" }).priceMin, 5);
  assert.equal(parse("prices", { priceMax: "5" }).priceMax, 5);
  assert.deepEqual(errorsOf("prices", { priceMin: "5", priceMax: "5" }), {});
});

test("wrong prices are refused", () => {
  assert.deepEqual(errorsOf("prices", { priceMin: "6", priceMax: "5" }), {
    priceMax: "priceRange",
  });
  assert.deepEqual(errorsOf("prices", { priceMin: "x" }), { priceMin: "price" });
  assert.ok("currency" in errorsOf("prices", { currency: "XXX" }));
});

const vendorPackage = {
  id,
  titleAr: "باقة",
  titleEn: "Package",
  onRequest: false,
  price: "10,000",
  description: "",
};
const packageErrors = (changes) =>
  errorsOf("prices", { packages: [vendorPackage, { ...vendorPackage, ...changes }] });

test("a package has a price, or a price on request", () => {
  const packages = [vendorPackage, { ...vendorPackage, onRequest: true, price: "" }];
  assert.deepEqual(
    parse("prices", { packages }).packages.map(({ price }) => price),
    [10000, null],
  );
  assert.deepEqual(packageErrors({ price: "" }), { "packages.1.price": "packagePrice" });
  assert.deepEqual(packageErrors({ price: "x" }), { "packages.1.price": "price" });
});

test("a package needs a title in one language", () => {
  assert.deepEqual(packageErrors({ titleAr: "" }), {});
  assert.deepEqual(packageErrors({ titleEn: " " }), {});
  assert.deepEqual(packageErrors({ titleAr: " ", titleEn: "", price: "" }), {
    "packages.1.titleAr": "packageTitle",
    "packages.1.price": "packagePrice",
  });
});

test("a package's id must be a UUID", () => {
  assert.ok("packages.1.id" in packageErrors({ id: "x),(y" }));
});

test("the number of packages is limited", () => {
  const list = (length) => ({ packages: Array(length).fill(vendorPackage) });
  assert.deepEqual(errorsOf("prices", list(limits.packages)), {});
  assert.ok("packages" in errorsOf("prices", list(limits.packages + 1)));
});

// ---------------------------------------------------------------------------
test("a point of the database is read", () => {
  const { lat, lng } = parsePoint("0101000020E610000062A1D634EF204740022B8716D90E3F40");
  assert.equal(lat.toFixed(4), "31.0580");
  assert.equal(lng.toFixed(4), "46.2573");
});

test("a point is written with its longitude first", () => {
  assert.equal(formatPoint({ lat: 31.05, lng: 46.25 }), "SRID=4326;POINT(46.25 31.05)");
});

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}

test("every error is translated", () => {
  for (const locale of ["ar", "en"]) {
    const keys = Object.keys(messages[locale].Listing.fieldErrors);
    assert.deepEqual(keys.sort(), [...fieldErrorKeys].sort());
  }
});

test("both languages have the same messages", () => {
  const keysOf = (value, path = "") =>
    typeof value === "string"
      ? [path]
      : Object.entries(value).flatMap(([key, child]) => keysOf(child, `${path}.${key}`));
  assert.deepEqual(keysOf(messages.ar).sort(), keysOf(messages.en).sort());
});
