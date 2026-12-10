import { hasLocale } from "next-intl";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { withLocale, withoutLocale } from "./lib/paths";
import { refreshSession } from "./lib/supabase/proxy";

const handleI18n = createMiddleware(routing);

const protectedPaths = /^\/account(?:\/|$)/;

export default async function proxy(request: NextRequest) {
  // The session comes first: next-intl copies the request headers into its
  // response, so it has to see refreshed cookies. They are then added to the
  // response next-intl made, which keeps its redirect and locale cookie.
  const session = await refreshSession(request);
  let response = handleI18n(request);

  const { pathname, search } = request.nextUrl;
  const locale = pathname.split("/")[1];
  const path = withoutLocale(pathname);

  // For a proper HTTP redirect. The pages check the session themselves too.
  if (hasLocale(routing.locales, locale) && protectedPaths.test(path) && !session.isSignedIn) {
    const url = new URL(withLocale("/login", locale), request.url);
    url.searchParams.set("next", path + search);
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    response = redirect;
  }

  return session.applyTo(response);
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
