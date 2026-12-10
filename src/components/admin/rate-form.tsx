"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { saveRate, type AdminError } from "@/app/[locale]/admin/actions";
import type { ExchangeRate } from "@/lib/admin/data";
import { rateSchema } from "@/lib/admin/validation";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

export function RateForm({ rate }: { rate: ExchangeRate }) {
  const t = useTranslations("Admin");
  const format = useFormatter();
  const { currency } = rate;
  const [value, setValue] = useState(String(rate.iqd_per_unit));
  const [isInvalid, setIsInvalid] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState<AdminError | "network" | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    const isValid = rateSchema.safeParse(value).success;
    setIsInvalid(!isValid);
    setIsSaved(false);
    setError(null);
    if (!isValid) return;
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await saveRate(currency, value)).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        setError(result);
        setIsSaved(!result);
      });
    });
  }

  return (
    <Card className="p-5">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("rates.label", { currency })}
          hint={t("rates.updated", {
            date: format.dateTime(new Date(rate.updated_at), "withTime"),
          })}
          error={isInvalid ? t("rates.invalid") : undefined}
          name={currency}
          dir="ltr"
          inputMode="decimal"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        {isSaved && <Notice tone="success">{t("saved")}</Notice>}
        {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
        <Button type="submit" size="sm" className="self-start" disabled={isPending}>
          {isPending ? t("saving") : t("save")}
        </Button>
      </form>
    </Card>
  );
}
