"use client";

import { Link } from "@/i18n/navigation";
import { explorePath } from "@/lib/explore/query";
import { savePlace } from "@/lib/explore/save-place";

type CityLinkProps = { slug: string; name: string; category: string | null };

/** Goes to a city, which is remembered as the visitor's choice. */
export function CityLink({ slug, name, category }: CityLinkProps) {
  return (
    <Link
      href={explorePath({ kind: "city", slug }, category)}
      prefetch={false}
      className="flex min-h-12 items-center justify-center rounded-xl border border-line bg-sand px-3 text-center font-medium hover:border-cocoa"
      onClick={() => savePlace({ kind: "city", slug })}
    >
      {name}
    </Link>
  );
}
