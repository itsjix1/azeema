"use server";

import { refresh } from "next/cache";
import { maxDisplayNameLength } from "@/lib/limits";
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
