import { hasLocale } from "next-intl";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { parseCoordinates } from "./lib/explore/query";
import { withLocale, withoutLocale } from "./lib/paths";
import { refreshSession } from "./lib/supabase/proxy";

const handleI18n = createMiddleware(routing);

// Pages for signed-in users, and where to send everyone else.
const protectedPaths = [
  { path: /^\/(?:account|dashboard|admin)(?:\/|$)/, signIn: "/login" },
  { path: /^\/vendor\/new(?:\/|$)/, signIn: "/signup" },
];

const adminPath = /^\/admin(?:\/|$)/;
const vendorPath = /^\/vendors\/([^/]+)\/?$/;
const explorePath = /^\/explore\/([^/]+)(?:\/([^/]+))?\/?$/;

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

/** Whether the user may see the admin panel. Not if that cannot be told. */
async function isAdmin({ supabase }: Session) {
  const { data } = await supabase.rpc("is_admin");
  return data === true;
}

/** Whether there is such a city, or "near-me", and such a category if one is given. */
async function canExplore({ supabase }: Session, city: string, category: string | undefined) {
  const [cities, categories] = await Promise.all([
    city === "near-me" ? null : supabase.from("cities").select("slug").eq("slug", city),
    category === undefined
      ? null
      : supabase.from("categories").select("slug").eq("slug", category).eq("is_active", true),
  ]);
  // After an error, the page deals with it.
  return [cities, categories].every((found) => !found || found.error || found.data.length > 0);
}

/** The address with rounded coordinates, if it has exact ones. The page would repeat them. */
function withRoundedCoordinates(url: URL): URL | null {
  const [lat, lng] = ["lat", "lng"].map((name) => url.searchParams.get(name));
  if (lat === null && lng === null) return null;
  const point = parseCoordinates(lat, lng);
  if (point && String(point.lat) === lat && String(point.lng) === lng) return null;
  const rounded = new URL(url);
  for (const name of ["lat", "lng"] as const) {
    if (point) rounded.searchParams.set(name, String(point[name]));
    else rounded.searchParams.delete(name);
  }
  return rounded;
}

/** A redirect that keeps the cookies of the response it replaces. */
function redirectTo(url: URL, response: NextResponse) {
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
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
    response = redirectTo(url, response);
  }

  // To everyone else, the admin panel does not exist.
  if (isLocalized && adminPath.test(path) && session.userId && !(await isAdmin(session))) {
    const url = new URL(withLocale("/admin/not-found", locale), request.url);
    response = NextResponse.rewrite(url, { request: { headers: request.headers } });
  }

  // A page that has to look something up can no longer answer with status 404.
  const slug = vendorPath.exec(path)?.[1];
  if (isLocalized && slug && !(await canSeeVendor(session, slug))) {
    const url = new URL(withLocale("/vendors/not-found", locale), request.url);
    response = NextResponse.rewrite(url, { request: { headers: request.headers } });
  }

  const [, city, category] = explorePath.exec(path) ?? [];
  if (isLocalized && city) {
    const rounded = city === "near-me" ? withRoundedCoordinates(new URL(request.url)) : null;
    if (rounded) {
      response = redirectTo(rounded, response);
    } else if (!(await canExplore(session, city, category))) {
      const url = new URL(withLocale("/explore/not-found", locale), request.url);
      response = NextResponse.rewrite(url, { request: { headers: request.headers } });
    }
  }

  return session.applyTo(response);
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
