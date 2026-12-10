"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { deleteOwnAccount } from "@/lib/account/delete";
import { maxDisplayNameLength } from "@/lib/limits";
import { withLocale } from "@/lib/paths";
import { asUser } from "@/lib/supabase/as-user";
import { createClient, getUserId } from "@/lib/supabase/server";

// next-intl cannot tell the locale inside a Server Action, so results are
// returned as keys for the form to translate.
export type SaveResult = { value: string; status: "saved" | "tooLong" | "error" };

export async function updateDisplayName(
  _previous: unknown,
  formData: FormData,
): Promise<SaveResult> {
  const value = String(formData.get("displayName") ?? "").trim();
  if (value.length > maxDisplayNameLength) return { value, status: "tooLong" };

  const userId = await getUserId();
  if (!userId) return { value, status: "error" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ display_name: value || null })
    .eq("id", userId)
    .select("display_name")
    .maybeSingle();
  if (error || !data) return { value, status: "error" };

  refresh();
  return { value, status: "saved" };
}

export type DeletionResult = {
  error: "blocked" | "lastAdmin" | "notConfirmed" | "signedOut" | "notAllowed" | "generic";
};

/** Returns only if the account could not be deleted. */
export async function deleteAccount(
  locale: string,
  _previous: unknown,
  formData: FormData,
): Promise<DeletionResult> {
  if (formData.get("confirm") !== "on") return { error: "notConfirmed" };

  const { error } = await asUser<{ error: DeletionResult["error"] | null }>(
    async (supabase, userId) => ({ error: await deleteOwnAccount(supabase, userId) }),
  );
  if (error) return { error };

  // Signing out would fail: the session is gone already.
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (/^sb-.+-auth-token/.test(name)) cookieStore.delete(name);
  }
  const language = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  redirect(withLocale("/login?deleted=1", language));
}
