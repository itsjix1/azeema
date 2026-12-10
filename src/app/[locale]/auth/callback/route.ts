import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { safeNextPath, withLocale } from "@/lib/paths";
import { createClient } from "@/lib/supabase/server";

/**
 * Where Google, and the links in emails, lead. Turns either into a session.
 * `code` only works in the browser that asked for it; `token_hash` works
 * anywhere, and is what the templates in supabase/templates use.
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
  const type = query.get("type");
  const isRecovery = query.get("next") === "/reset-password" || type === "recovery";

  const supabase = await createClient();
  let isSignedIn = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    isSignedIn = !error;
  } else if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: isRecovery ? "recovery" : type === "email_change" ? "email_change" : "email",
    });
    isSignedIn = !error;
  }

  const next = isRecovery ? "/reset-password" : safeNextPath(query.get("next"));
  if (isSignedIn) redirect(withLocale(next, locale));
  if (isRecovery) redirect(withLocale("/forgot-password?error=link", locale));
  const failure = new URLSearchParams({ error: query.get("via") === "google" ? "google" : "link" });
  if (next !== "/") failure.set("next", next);
  redirect(withLocale(`/login?${failure}`, locale));
}
