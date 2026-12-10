import { cache } from "react";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { withLocale } from "@/lib/paths";
import { createClient, getUserId } from "@/lib/supabase/server";

/** Whether the signed-in user is an admin who is not banned. */
export const isAdmin = cache(async (): Promise<boolean> => {
  if (!(await getUserId())) return false;
  const supabase = await createClient();
  const { data } = await supabase.rpc("is_admin").throwOnError();
  return data === true;
});

/**
 * To be called by everything that shows something to admins only, before it
 * loads anything. The proxy turns others away earlier, but is not relied on.
 */
export async function requireAdmin(): Promise<string> {
  const userId = await getUserId();
  if (!userId) redirect(withLocale("/login?next=/admin", await getLocale()));
  if (!(await isAdmin())) notFound();
  return userId;
}
