// How the public page of a vendor presents prices, texts and links.
import assert from "node:assert/strict";
import { test } from "node:test";
import { circleAround } from "../src/lib/geo.ts";
import {
  formatMoney,
  getPriceRange,
  localize,
  summarize,
  toScriptJson,
  whatsappUrl,
} from "../src/lib/vendor/format.ts";

/** Without invisible direction marks, and with ordinary spaces. */
const plain = (text) => text.replace(/[‎‏؜]/g, "").replace(/\s/g, " ");

for (const [amount, currency, locale, expected] of [
  [250000, "IQD", "en", "IQD 250,000"],
  [250000, "IQD", "ar", "250,000 د.ع."],
  [1500, "USD", "en", "$1,500"],
  [1500, "USD", "ar", "1,500 US$"],
  [1500, "EUR", "en", "€1,500"],
  [1500, "EUR", "ar", "1,500 €"],
  [0, "IQD", "en", "IQD 0"],
]) {
  test(`${amount} ${currency} in ${locale}`, () => {
    assert.equal(plain(formatMoney(amount, currency, locale)), expected);
  });
}

test("amounts never use Arabic-Indic digits", () => {
  for (const currency of ["IQD", "USD", "EUR"]) {
    assert.doesNotMatch(formatMoney(1234567890, currency, "ar"), /[٠-٩۰-۹]/);
  }
});

test("a price range may be open, a single price, or missing", () => {
  const range = (min, max) => getPriceRange(min, max, "USD", "en");
  assert.deepEqual(range(5, 10), { kind: "priceRange", min: "$5", max: "$10" });
  assert.deepEqual(range(5, 5), { kind: "single", price: "$5" });
  assert.deepEqual(range(5, null), { kind: "priceFrom", min: "$5" });
  assert.deepEqual(range(null, 10), { kind: "priceUpTo", max: "$10" });
  assert.deepEqual(range(0, 10), { kind: "priceRange", min: "$0", max: "$10" });
  assert.equal(range(null, null), null);
});

test("a text is taken from the other language when it is missing", () => {
  const both = { ar: "نبذة", en: "About" };
  assert.deepEqual(localize(both, "ar"), { text: "نبذة", locale: "ar", isFallback: false });
  assert.deepEqual(localize(both, "en"), { text: "About", locale: "en", isFallback: false });
  for (const ar of [null, "", "  "]) {
    const expected = { text: "About", locale: "en", isFallback: true };
    assert.deepEqual(localize({ ar, en: "About" }, "ar"), expected);
  }
  assert.deepEqual(localize({ ar: "نبذة", en: null }, "en"), {
    text: "نبذة",
    locale: "ar",
    isFallback: true,
  });
  assert.equal(localize({ ar: null, en: " " }, "ar"), null);
});

test("a summary ends between words", () => {
  assert.equal(summarize("Cakes\n\n for  parties "), "Cakes for parties");
  assert.equal(summarize("Cakes for every party", 12), "Cakes for…");
  assert.equal(summarize("x".repeat(20), 10), `${"x".repeat(10)}…`);
});

test("a WhatsApp link has only digits, and a message in both languages", () => {
  const url = new URL(whatsappUrl("+964 770-123 4567", "Um Ali & Co #1"));
  assert.equal(url.origin + url.pathname, "https://wa.me/9647701234567");
  const message = url.searchParams.get("text");
  assert.equal(message.match(/Um Ali & Co #1/g).length, 2);
  assert.match(message, /عزيمة/);
  assert.match(message, /Azeema/);
});

test("JSON cannot end the script element that it is in", () => {
  const value = { name: "</script><script>alert(1)</script>" };
  const json = toScriptJson(value);
  assert.doesNotMatch(json, /</);
  assert.deepEqual(JSON.parse(json), value);
});

test("every corner of a circle is as far from its center", () => {
  const center = { lat: 30.5, lng: 47.8 };
  const corners = circleAround(center, 1.5);
  assert.deepEqual(corners[0], corners.at(-1));
  const radians = (degrees) => (degrees * Math.PI) / 180;
  for (const [lng, lat] of corners) {
    const a =
      Math.sin(radians(lat - center.lat) / 2) ** 2 +
      Math.cos(radians(lat)) *
        Math.cos(radians(center.lat)) *
        Math.sin(radians(lng - center.lng) / 2) ** 2;
    const km = 2 * 6371 * Math.asin(Math.sqrt(a));
    assert.ok(Math.abs(km - 1.5) < 0.01, `${km} km`);
  }
});
