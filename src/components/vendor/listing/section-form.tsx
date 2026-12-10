"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { ListingError } from "@/app/[locale]/vendor/actions";
import type { Lookups } from "@/lib/vendor/load";
import {
  getFieldErrors,
  isSectionValid,
  type ListingValues,
  type Section,
} from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { BasicsFields } from "./basics-fields";
import { ContactFields } from "./contact-fields";
import { LocationFields } from "./location-fields";
import { PricesFields } from "./prices-fields";

export type ActionError = ListingError | "network";

type SectionFormProps = {
  section: Section;
  values: ListingValues;
  onChange: (values: ListingValues) => void;
  lookups: Lookups;
  /** Called with valid values only. */
  onSubmit: () => Promise<ActionError | null>;
  submitLabel: string;
  /** A button next to the one that submits. */
  otherButton?: ReactNode;
};

/** The form of one section of a listing, for both the wizard and the dashboard. */
export function SectionForm({
  section,
  values,
  onChange,
  lookups,
  onSubmit,
  submitLabel,
  otherButton,
}: SectionFormProps) {
  const t = useTranslations("Listing");
  const form = useRef<HTMLFormElement>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [error, setError] = useState<ActionError | null>(null);
  const [isPending, startTransition] = useTransition();

  // Fields are only marked after a failed attempt, then as they are edited.
  const errors = failedAttempts > 0 ? getFieldErrors(section, values[section]) : {};

  useEffect(() => {
    if (failedAttempts === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus();
  }, [failedAttempts]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    setError(null);
    if (!isSectionValid(section, values[section])) {
      setFailedAttempts((count) => count + 1);
      return;
    }
    startTransition(async () => {
      let result: ActionError | null;
      try {
        result = await onSubmit();
      } catch {
        result = "network";
      }
      startTransition(() => setError(result));
    });
  }

  const change = (changes: object) =>
    onChange({ ...values, [section]: { ...values[section], ...changes } });

  return (
    <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-6">
      {section === "basics" && (
        <BasicsFields
          values={values.basics}
          errors={errors}
          onChange={change}
          categories={lookups.categories}
        />
      )}
      {section === "location" && (
        <LocationFields
          values={values.location}
          errors={errors}
          onChange={change}
          cities={lookups.cities}
        />
      )}
      {section === "contact" && (
        <ContactFields values={values.contact} errors={errors} onChange={change} />
      )}
      {section === "prices" && (
        <PricesFields values={values.prices} errors={errors} onChange={change} />
      )}

      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      {Object.keys(errors).length > 0 && <Notice tone="error">{t("fixErrors")}</Notice>}
      <div className="flex flex-wrap justify-between gap-3">
        {otherButton}
        <Button type="submit" disabled={isPending} className="ms-auto">
          {isPending ? t("saving") : submitLabel}
        </Button>
      </div>
    </form>
  );
}
