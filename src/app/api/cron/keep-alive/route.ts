import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

const hash = (value: string) => createHash("sha256").update(value).digest();

/**
 * Called once a day, see vercel.json, with the secret that Vercel takes from
 * CRON_SECRET. Reading from the database keeps Supabase from pausing the
 * project when nobody visits for a week.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  // Hashes have the same length, which the comparison needs.
  if (!secret || !timingSafeEqual(hash(authorization), hash(`Bearer ${secret}`))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createPublicClient();
  const read = await supabase.from("cities").select("slug").limit(1);
  const cleanup = await supabase.rpc("delete_old_contact_reveals");
  for (const { error } of [read, cleanup]) {
    if (error) console.error("The daily job failed", error);
  }
  const isDone = !read.error && !cleanup.error;
  return Response.json({ ok: isDone }, { status: isDone ? 200 : 500 });
}
