// How the public page of a vendor presents what is in the database. No imports
// from this project, so that tests/vendor-format.test.mjs can load this file
// as it is.

type Locale = "ar" | "en";

/** A text in one or both languages. */
export type Bilingual = { ar: string | null; en: string | null };

/** An amount in a currency, with Western digits in both languages. */
export function formatMoney(amount: number, currency: string, locale: Locale) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    numberingSystem: "latn",
    maximumFractionDigits: 0,
  }).format(amount);
}

export type PriceRange =
  | { kind: "single"; price: string }
  | { kind: "priceRange"; min: string; max: string }
  | { kind: "priceFrom"; min: string }
  | { kind: "priceUpTo"; max: string };

/** The kinds other than "single" are the keys of translated messages. */
export function getPriceRange(
  priceMin: number | null,
  priceMax: number | null,
  currency: string,
  locale: Locale,
): PriceRange | null {
  const min = priceMin === null ? null : formatMoney(priceMin, currency, locale);
  const max = priceMax === null ? null : formatMoney(priceMax, currency, locale);
  if (min !== null && max !== null) {
    return min === max ? { kind: "single", price: min } : { kind: "priceRange", min, max };
  }
  if (min !== null) return { kind: "priceFrom", min };
  if (max !== null) return { kind: "priceUpTo", max };
  return null;
}

/** The text in this language, or else in the other one. Null if there is none. */
export function localize(
  text: Bilingual,
  locale: Locale,
): { text: string; locale: Locale; isFallback: boolean } | null {
  const other = locale === "ar" ? "en" : "ar";
  for (const language of [locale, other] as const) {
    const value = text[language]?.trim();
    if (value) return { text: value, locale: language, isFallback: language !== locale };
  }
  return null;
}

/** Cuts a text between words, for search results. */
export function summarize(text: string, maxLength = 160) {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= maxLength) return line;
  // Without the last word, which may be incomplete, unless that is all there is.
  return `${line.slice(0, maxLength).replace(/\s+\S*$/, "")}…`;
}

/** A link to WhatsApp with a first message, in both languages. */
export function whatsappUrl(phone: string, vendorName: string) {
  const message = [
    `مرحبًا، وجدت "${vendorName}" على عزيمة وأود الاستفسار عن خدماتكم.`,
    `Hello, I found "${vendorName}" on Azeema and would like to ask about your services.`,
  ].join("\n\n");
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

/** JSON that is safe inside a script element. */
export function toScriptJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
