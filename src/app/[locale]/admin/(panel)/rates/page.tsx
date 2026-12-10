import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { LoadError, orNull, Title } from "@/components/admin/parts";
import { RateForm } from "@/components/admin/rate-form";
import { requireAdmin } from "@/lib/admin/access";
import { loadExchangeRates } from "@/lib/admin/data";

export default async function RatesPage() {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.rates")}</Title>
      <p className="text-muted">{t("rates.intro")}</p>
      <Suspense fallback={<div className="min-h-96" />}>
        <Rates />
      </Suspense>
    </>
  );
}

async function Rates() {
  await requireAdmin();
  const rates = await orNull(loadExchangeRates());
  if (!rates) return <LoadError />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {rates.map((rate) => (
        <RateForm key={rate.currency} rate={rate} />
      ))}
    </div>
  );
}
