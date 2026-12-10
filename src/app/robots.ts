import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { withLocale } from "@/lib/paths";
import { siteUrl } from "@/lib/site-url";

const privatePaths = [
  "/admin",
  "/dashboard",
  "/account",
  "/explore/near-me",
  "/auth",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: routing.locales.flatMap((locale) =>
        privatePaths.map((path) => withLocale(path, locale)),
      ),
    },
    sitemap: new URL("/sitemap.xml", siteUrl).href,
  };
}
