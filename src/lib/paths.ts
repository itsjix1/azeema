import { routing } from "@/i18n/routing";

const localePrefix = new RegExp(`^/(?:${routing.locales.join("|")})(?=/|$)`);
const authPaths = /^\/(?:login|signup|forgot-password|reset-password|auth)(?:\/|$)/;

/** "/en/account" -> "/account" */
export function withoutLocale(pathname: string) {
  return pathname.replace(localePrefix, "") || "/";
}

/** "/account" -> "/en/account" */
export function withLocale(path: string, locale: string) {
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/**
 * The page to return to after logging in, without its locale. Anything that is
 * not a path within this site becomes "/", as do the auth pages themselves.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value?.startsWith("/")) return "/";

  // Parse it the way a browser would, which also catches "//host", "/\host"
  // and hosts hidden behind control characters.
  const base = "http://internal.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return "/";
  }
  if (url.origin !== base) return "/";

  const path = withoutLocale(url.pathname);
  if (path.startsWith("//") || authPaths.test(path)) return "/";
  return path + url.search;
}
