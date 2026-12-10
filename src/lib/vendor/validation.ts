// The rules of a vendor's listing, shared by the forms and the server. Error
// messages are keys of translated messages. No imports from this project, so
// that tests/vendor-validation.test.mjs can load this file as it is.
import { z } from "zod";

export const limits = {
  businessName: 80,
  bio: 1000,
  areaLabel: 80,
  priceNote: 200,
  packageTitle: 80,
  packageDescription: 500,
  packages: 20,
  minRadiusKm: 1,
  maxRadiusKm: 50,
  price: 1_000_000_000,
};
export const defaultCountryCode = "+964";
export const currencies = ["IQD", "USD", "EUR"] as const;
export const sections = ["basics", "location", "contact", "prices"] as const;
export type Section = (typeof sections)[number];

// ---------------------------------------------------------------------------
// What the forms hold
// ---------------------------------------------------------------------------
export type Coordinates = { lat: number; lng: number };

export type PackageValues = {
  id: string;
  titleAr: string;
  titleEn: string;
  onRequest: boolean;
  price: string;
  description: string;
};

export type ListingValues = {
  basics: { businessName: string; categoryIds: string[]; bioAr: string; bioEn: string };
  location: {
    cityId: string;
    areaLabel: string;
    location: Coordinates | null;
    radiusKm: number;
  };
  contact: {
    countryCode: string;
    phone: string;
    whatsappSame: boolean;
    whatsappCountryCode: string;
    whatsapp: string;
    instagram: string;
  };
  prices: {
    currency: string;
    priceMin: string;
    priceMax: string;
    priceNote: string;
    packages: PackageValues[];
  };
};

export const emptyListing: ListingValues = {
  basics: { businessName: "", categoryIds: [], bioAr: "", bioEn: "" },
  location: { cityId: "", areaLabel: "", location: null, radiusKm: 10 },
  contact: {
    countryCode: defaultCountryCode,
    phone: "",
    whatsappSame: true,
    whatsappCountryCode: defaultCountryCode,
    whatsapp: "",
    instagram: "",
  },
  prices: { currency: currencies[0], priceMin: "", priceMax: "", priceNote: "", packages: [] },
};

// ---------------------------------------------------------------------------
// Parsing what people type
// ---------------------------------------------------------------------------

/** Turns Arabic-Indic and Persian digits into 0-9, and drops invisible direction marks. */
function normalizeDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "")
    .trim();
}

/** "964", "+964" or "00964" -> "964", or null. */
function parseCountryCode(value: string): string | null {
  const code = normalizeDigits(value).replace(/^(?:\+|00)/, "");
  return /^[1-9]\d{0,2}$/.test(code) ? code : null;
}

/** An E.164 number, or null. A number typed in full ignores the country code. */
export function toE164(countryCode: string, value: string): string | null {
  const number = normalizeDigits(value).replace(/[\s().\-\u2010-\u2015]/g, "");
  const typedInFull = /^(?:\+|00)(\d+)$/.exec(number);

  let digits: string;
  if (typedInFull) {
    digits = typedInFull[1];
  } else {
    const code = parseCountryCode(countryCode);
    if (!code || !/^\d+$/.test(number)) return null;
    // No Iraqi number starts with 964, so it is the country code.
    const isRepeated = code === "964" && number.startsWith("964");
    digits = isRepeated ? number : code + number.replace(/^0/, "");
  }

  if (digits.startsWith("964")) {
    digits = digits.replace(/^9640/, "964");
    // A mobile, or an area code with a landline.
    if (!/^964(?:7\d{9}|[1-6]\d{7,8})$/.test(digits)) return null;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

/** "+9647701234567" -> ["+964", "7701234567"]. Calling codes are never prefixes of others. */
export function splitE164(value: string): [countryCode: string, number: string] {
  const match =
    /^\+(1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})(\d+)$/.exec(value);
  return match ? [`+${match[1]}`, match[2]] : [defaultCountryCode, value];
}

/** The handle in "@name", "name" or a link to a profile. Null if there is none. */
export function toInstagramHandle(value: string): string | null {
  const link = /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]*)/i.exec(value.trim());
  const handle = (link ? link[1] : value.trim()).replace(/^@/, "").toLowerCase();
  if (link && /^(?:p|reel|reels|stories|explore|tv)$/.test(handle)) return null;
  return /^(?!\.)(?!.*\.\.)[a-z0-9._]{1,30}(?<!\.)$/.test(handle) ? handle : null;
}

/** A whole amount, with or without thousands separators. Null if it is not one. */
export function toAmount(value: string): number | null {
  const digits = normalizeDigits(value).replace(/[\s,،٬]/g, "");
  if (!/^\d{1,10}$/.test(digits)) return null;
  const amount = Number(digits);
  return amount <= limits.price ? amount : null;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------
const text = (max: number) => z.string().trim().max(max, "tooLong");
const requiredText = (max: number) => text(max).min(1, "required");

const basics = z
  .object({
    businessName: requiredText(limits.businessName),
    categoryIds: z.array(z.guid()).min(1, "chooseCategory").max(100),
    bioAr: text(limits.bio),
    bioEn: text(limits.bio),
  })
  .refine(({ bioAr, bioEn }) => bioAr || bioEn, { path: ["bioAr"], error: "bioRequired" });

const location = z.object({
  cityId: z.guid("chooseCity"),
  areaLabel: text(limits.areaLabel),
  location: z.object(
    { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) },
    "placePin",
  ),
  radiusKm: z
    .number("radius")
    .int("radius")
    .min(limits.minRadiusKm, "radius")
    .max(limits.maxRadiusKm, "radius"),
});

const contact = z
  .object({
    countryCode: z.string(),
    phone: z.string().trim(),
    whatsappSame: z.boolean(),
    whatsappCountryCode: z.string(),
    whatsapp: z.string().trim(),
    instagram: z.string().trim(),
  })
  .transform((values, context) => {
    const fail = (field: keyof typeof values, message: string) => {
      context.addIssue({ code: "custom", path: [field], message });
      return null;
    };
    const parseNumber = (
      codeField: "countryCode" | "whatsappCountryCode",
      field: "phone" | "whatsapp",
    ) => {
      const isTypedInFull = /^(?:\+|00)/.test(normalizeDigits(values[field]));
      if (!isTypedInFull && !parseCountryCode(values[codeField])) {
        return fail(codeField, "countryCode");
      }
      return toE164(values[codeField], values[field]) ?? fail(field, "phone");
    };

    const phone = values.phone
      ? parseNumber("countryCode", "phone")
      : fail("phone", "required");

    let whatsapp: string | null = null;
    if (values.whatsappSame) whatsapp = phone;
    else if (values.whatsapp) whatsapp = parseNumber("whatsappCountryCode", "whatsapp");

    let instagram: string | null = null;
    if (values.instagram) {
      instagram = toInstagramHandle(values.instagram) ?? fail("instagram", "instagram");
    }
    // Without a phone number there is an issue, so this is never returned.
    return { phone: phone ?? "", whatsapp, instagram };
  });

const amount = z.string().transform((value, context) => {
  if (!value.trim()) return null;
  const result = toAmount(value);
  if (result === null) context.addIssue({ code: "custom", message: "price" });
  return result;
});

const vendorPackage = z
  .object({
    id: z.guid(),
    titleAr: text(limits.packageTitle),
    titleEn: text(limits.packageTitle),
    onRequest: z.boolean(),
    price: amount,
    description: text(limits.packageDescription),
  })
  .refine(({ titleAr, titleEn }) => titleAr || titleEn, {
    path: ["titleAr"],
    error: "packageTitle",
  })
  .refine(({ onRequest, price }) => onRequest || price !== null, {
    path: ["price"],
    error: "packagePrice",
  })
  .transform(({ onRequest, price, ...values }) => ({
    ...values,
    /** Null means on request. */
    price: onRequest ? null : price,
  }));

const prices = z
  .object({
    currency: z.enum(currencies),
    priceMin: amount,
    priceMax: amount,
    priceNote: text(limits.priceNote),
    packages: z.array(vendorPackage).max(limits.packages),
  })
  .refine(
    ({ priceMin, priceMax }) => priceMin === null || priceMax === null || priceMin <= priceMax,
    { path: ["priceMax"], error: "priceRange" },
  );

export const sectionSchemas = { basics, location, contact, prices };
export const listingSchema = z.object(sectionSchemas);
export type Listing = z.output<typeof listingSchema>;

// ---------------------------------------------------------------------------
// Errors of a form
// ---------------------------------------------------------------------------
export const fieldErrorKeys = [
  "required",
  "tooLong",
  "chooseCategory",
  "bioRequired",
  "chooseCity",
  "placePin",
  "radius",
  "countryCode",
  "phone",
  "instagram",
  "price",
  "priceRange",
  "packageTitle",
  "packagePrice",
  "invalid",
] as const;
export type FieldErrorKey = (typeof fieldErrorKeys)[number];

/** The first error of each field, by its path: "phone" or "packages.0.titleAr". */
export type FieldErrors = Record<string, FieldErrorKey>;

export function getFieldErrors(section: Section, values: unknown): FieldErrors {
  const result = sectionSchemas[section].safeParse(values);
  const errors: FieldErrors = {};
  for (const { path, message } of result.error?.issues ?? []) {
    const key = fieldErrorKeys.find((key) => key === message) ?? "invalid";
    errors[path.join(".")] ??= key;
  }
  return errors;
}

export function isSectionValid(section: Section, values: unknown) {
  return sectionSchemas[section].safeParse(values).success;
}
