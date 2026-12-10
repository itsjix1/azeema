"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { saveTaxon, type AdminError } from "@/app/[locale]/admin/actions";
import type { Taxon } from "@/lib/admin/data";
import {
  emptyTaxon,
  invalidTaxonFields,
  type TaxonField,
  type TaxonKind,
  type TaxonValues,
} from "@/lib/admin/validation";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/** Changes a category, event type or city, or adds one if `taxon` is null. */
export function TaxonEditor({ kind, taxon }: { kind: TaxonKind; taxon: Taxon | null }) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  // What is being entered, while editing.
  const [draft, setDraft] = useState<TaxonValues | null>(null);
  const [isChecked, setIsChecked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState<AdminError | "network" | null>(null);
  const [isPending, startTransition] = useTransition();

  function show(values: TaxonValues | null) {
    setDraft(values);
    setIsChecked(false);
    setIsSaved(false);
    setError(null);
  }

  const invalid = draft && isChecked ? invalidTaxonFields(kind, draft) : [];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || isPending) return;
    setIsChecked(true);
    setError(null);
    if (invalidTaxonFields(kind, draft).length > 0) return;
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await saveTaxon(kind, taxon?.id ?? null, draft)).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        if (result) return setError(result);
        show(null);
        setIsSaved(true);
      });
    });
  }

  const savedNotice = isSaved && <Notice tone="success">{t("saved")}</Notice>;
  if (!draft && !taxon) {
    return (
      <div className="flex flex-col items-start gap-3">
        {savedNotice}
        <Button size="sm" onClick={() => show(emptyTaxon)}>
          {t(`taxonomy.add.${kind}`)}
        </Button>
      </div>
    );
  }
  if (!draft && taxon) {
    const { nameAr, nameEn, slug, isActive } = taxon.values;
    const [name, otherName] = locale === "ar" ? [nameAr, nameEn] : [nameEn, nameAr];
    return (
      <div className="flex flex-col gap-2">
        {savedNotice}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 wrap-anywhere">
            <p className={isActive ? "font-medium" : "font-medium text-muted"}>
              <bdi>{name}</bdi> · <bdi>{otherName}</bdi>
              {!isActive && ` (${t("taxonomy.inactive")})`}
            </p>
            <p dir="ltr" className="text-sm text-muted rtl:text-end">
              {slug}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            aria-label={t("taxonomy.editNamed", { name })}
            onClick={() => show(taxon.values)}
          >
            {t("edit")}
          </Button>
        </div>
      </div>
    );
  }
  if (!draft) return null;

  const field = (name: Exclude<TaxonField, "isActive">) => ({
    label: t(`taxonomy.fields.${name}`),
    name,
    error: invalid.includes(name) ? t(`taxonomy.fieldErrors.${name}`) : undefined,
    value: draft[name],
    onChange: (event: { target: { value: string } }) =>
      setDraft({ ...draft, [name]: event.target.value }),
  });
  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex w-full flex-col gap-4 rounded-2xl border border-line p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field {...field("nameAr")} lang="ar" dir="rtl" maxLength={80} />
        <Field {...field("nameEn")} lang="en" dir="ltr" maxLength={80} />
        <Field
          {...field("slug")}
          hint={t(taxon ? "taxonomy.slugEditHint" : "taxonomy.slugHint")}
          dir="ltr"
          autoCapitalize="none"
          maxLength={60}
        />
        {kind === "cities" ? (
          <>
            <Field {...field("countryCode")} dir="ltr" maxLength={2} />
            <Field {...field("lat")} dir="ltr" />
            <Field {...field("lng")} dir="ltr" />
          </>
        ) : (
          <Field {...field("sortOrder")} dir="ltr" inputMode="numeric" />
        )}
      </div>
      {kind !== "cities" && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            name="isActive"
            className="size-5 accent-cocoa"
            checked={draft.isActive}
            onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })}
          />
          {t("taxonomy.fields.isActive")}
        </label>
      )}
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <div className="flex flex-wrap justify-between gap-3">
        <Button size="sm" variant="secondary" disabled={isPending} onClick={() => show(null)}>
          {t("cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
