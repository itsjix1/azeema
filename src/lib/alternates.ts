import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { withLocale } from "./paths";

/** Tells search engines about the same page in the other languages. */
export function getAlternates(path: string, locale: string): Metadata["alternates"] {
  return {
    canonical: withLocale(path, locale),
    languages: {
      ...Object.fromEntries(routing.locales.map((item) => [item, withLocale(path, item)])),
      "x-default": withLocale(path, routing.defaultLocale),
    },
  };
}
