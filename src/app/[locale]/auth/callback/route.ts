import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { safeNextPath, withLocale } from "@/lib/paths";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the links in confirmation and password reset emails lead. Turns the
 * link into a session. `code` only works in the browser that asked for the
 * email; `token_hash` works anywhere but needs customised email templates.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/[locale]/auth/callback">,
) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const isRecovery =
    query.get("next") === "/reset-password" || query.get("type") === "recovery";

  const supabase = await createClient();
  let isSignedIn = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    isSignedIn = !error;
  } else if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: isRecovery ? "recovery" : "email",
    });
    isSignedIn = !error;
  }

  const next = isRecovery ? "/reset-password" : safeNextPath(query.get("next"));
  const failed = isRecovery ? "/forgot-password?error=link" : "/login?error=link";
  redirect(withLocale(isSignedIn ? next : failed, locale));
}
