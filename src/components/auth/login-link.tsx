"use client";

import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/paths";

/** Links to the login page, which then returns to the current one. */
export function LoginLink({ className }: { className: string }) {
  const t = useTranslations("Auth");
  const next = safeNextPath(usePathname());

  return (
    <Link
      href={{ pathname: "/login", query: next === "/" ? undefined : { next } }}
      className={className}
    >
      <CircleUser aria-hidden className="size-6" />
      <span className="max-sm:sr-only">{t("login")}</span>
    </Link>
  );
}
