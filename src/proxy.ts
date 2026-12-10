import { hasLocale } from "next-intl";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { withLocale, withoutLocale } from "./lib/paths";
import { refreshSession } from "./lib/supabase/proxy";

const handleI18n = createMiddleware(routing);

// Pages for signed-in users, and where to send everyone else.
const protectedPaths = [
  { path: /^\/(?:account|dashboard)(?:\/|$)/, signIn: "/login" },
  { path: /^\/vendor\/new(?:\/|$)/, signIn: "/signup" },
];

const vendorPath = /^\/vendors\/([^/]+)\/?$/;

type Session = Awaited<ReturnType<typeof refreshSession>>;

/** Whether the listing is public, or belongs to the user. */
async function canSeeVendor({ supabase, userId }: Session, slug: string) {
  const { data, error } = await supabase
    .from("vendors")
    .select("id, owner_id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) return true; // The page deals with it.
  if (!data) return false;
  if (!userId || data.owner_id === userId) return true;
  // Admins can read every listing, public or not.
  const { data: isPublic } = await supabase.rpc("is_vendor_public", { vendor_id: data.id });
  return isPublic !== false;
}

export default async function proxy(request: NextRequest) {
  // The session comes first: next-intl copies the request headers into its
  // response, so it has to see refreshed cookies. They are then added to the
  // response next-intl made, which keeps its redirect and locale cookie.
  const session = await refreshSession(request);
  let response = handleI18n(request);

  const { pathname, search } = request.nextUrl;
  const locale = pathname.split("/")[1];
  const isLocalized = hasLocale(routing.locales, locale);
  const path = withoutLocale(pathname);

  // For a proper HTTP redirect. The pages check the session themselves too.
  const protection = protectedPaths.find((item) => item.path.test(path));
  if (isLocalized && protection && !session.userId) {
    const url = new URL(withLocale(protection.signIn, locale), request.url);
    url.searchParams.set("next", path + search);
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    response = redirect;
  }

  // A page that has to look something up can no longer answer with status 404.
  const slug = vendorPath.exec(path)?.[1];
  if (isLocalized && slug && !(await canSeeVendor(session, slug))) {
    const url = new URL(withLocale("/vendors/not-found", locale), request.url);
    response = NextResponse.rewrite(url, { request: { headers: request.headers } });
  }

  return session.applyTo(response);
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
