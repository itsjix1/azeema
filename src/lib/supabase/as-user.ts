import { createClient, getUserId } from "./server";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Runs a Server Action for the signed-in user. */
export async function asUser<T>(
  run: (supabase: Supabase, userId: string) => Promise<T>,
): Promise<T | { error: "signedOut" | "notAllowed" | "generic" }> {
  try {
    const userId = await getUserId();
    if (!userId) return { error: "signedOut" };
    return await run(await createClient(), userId);
  } catch (error) {
    // Refused by row level security, for example because the user is banned.
    const isRefused = (error as { code?: string } | null)?.code === "42501";
    if (!isRefused) console.error("A change could not be saved", error);
    return { error: isRefused ? "notAllowed" : "generic" };
  }
}
