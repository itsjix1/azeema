"use client";

import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";
import { withLocale } from "@/lib/paths";

type ErrorPageProps = { error: unknown; retry: () => void };

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const t = useTranslations("Status");
  const locale = useLocale();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage title={t("errorTitle")} text={t("errorText")}>
      <Button onClick={() => retry()}>{t("retry")}</Button>
      <Button variant="secondary" href={withLocale("/", locale)}>
        {t("backHome")}
      </Button>
    </StatusPage>
  );
}
