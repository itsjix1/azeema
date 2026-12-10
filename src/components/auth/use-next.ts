import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { safeNextPath, withLocale } from "@/lib/paths";

/** Where to go after logging in, from the ?next= parameter. */
export function useNext() {
  const locale = useLocale();
  const next = safeNextPath(useSearchParams().get("next"));

  return {
    /** For links to other auth pages, to carry the parameter along. */
    query: next === "/" ? undefined : { next },
    /** Loads the page in full, so that nothing cached while logged out remains. */
    go: () => window.location.assign(withLocale(next, locale)),
    callbackUrl: () => authCallbackUrl(locale, next),
  };
}

/** The address that an emailed link leads back to. */
export function authCallbackUrl(locale: string, next: string) {
  const url = new URL(withLocale("/auth/callback", locale), window.location.origin);
  url.searchParams.set("next", next);
  return url.toString();
}
