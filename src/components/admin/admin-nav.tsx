"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const pages = [
  { key: "overview", path: "/admin" },
  { key: "vendors", path: "/admin/vendors" },
  { key: "reports", path: "/admin/reports" },
  { key: "users", path: "/admin/users" },
  { key: "taxonomy", path: "/admin/taxonomy" },
  { key: "rates", path: "/admin/rates" },
  { key: "log", path: "/admin/log" },
] as const;

export function AdminNav() {
  const t = useTranslations("Admin");
  const pathname = usePathname();

  return (
    <nav aria-label={t("title")}>
      <ul className="flex flex-wrap gap-1 md:flex-col">
        {pages.map(({ key, path }) => (
          <li key={key}>
            <Link
              href={path}
              prefetch={false}
              aria-current={pathname === path ? "page" : undefined}
              className="flex min-h-11 items-center rounded-xl px-3 hover:bg-sand aria-[current=page]:bg-sand aria-[current=page]:font-bold aria-[current=page]:text-cocoa"
            >
              {t(`pages.${key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
