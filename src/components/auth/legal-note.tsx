"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const linkTo = (href: string) =>
  function LegalLink(children: ReactNode) {
    return (
      <Link href={href} className="text-cocoa underline underline-offset-4">
        {children}
      </Link>
    );
  };

/** Also on the login page: logging in with Google for the first time creates an account. */
export function LegalNote() {
  const t = useTranslations("Auth");
  return (
    <p className="text-sm text-muted">
      {t.rich("legalNote", { terms: linkTo("/terms"), privacy: linkTo("/privacy") })}
    </p>
  );
}
