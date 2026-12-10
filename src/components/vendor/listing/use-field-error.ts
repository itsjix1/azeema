import { useTranslations } from "next-intl";
import { limits, type FieldErrors } from "@/lib/vendor/validation";

/** The props of the fields of one section. */
export type SectionFieldsProps<Values> = {
  values: Values;
  errors: FieldErrors;
  onChange: (changes: Partial<Values>) => void;
};

/** Translates the errors of a form's fields. */
export function useFieldError(errors: FieldErrors) {
  const t = useTranslations("Listing.fieldErrors");
  return (field: string): string | undefined => {
    const key = errors[field];
    if (!key) return undefined;
    return t(key, { min: String(limits.minRadiusKm), max: String(limits.maxRadiusKm) });
  };
}
