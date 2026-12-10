import { useId } from "react";
import { useTranslations } from "next-intl";
import type { Lookups } from "@/lib/vendor/load";
import { limits, type ListingValues } from "@/lib/vendor/validation";
import { Field, FieldError, TextAreaField } from "../../ui/field";
import { useFieldError, type SectionFieldsProps } from "./use-field-error";

type Props = SectionFieldsProps<ListingValues["basics"]> & { categories: Lookups["categories"] };

export function BasicsFields({ values, errors, onChange, categories }: Props) {
  const t = useTranslations("Listing");
  const errorOf = useFieldError(errors);
  const categoryErrorId = useId();
  const categoryError = errorOf("categoryIds");

  return (
    <>
      <Field
        label={t("businessName")}
        name="businessName"
        autoComplete="organization"
        dir="auto"
        maxLength={limits.businessName}
        value={values.businessName}
        error={errorOf("businessName")}
        onChange={(event) => onChange({ businessName: event.target.value })}
      />

      <fieldset
        className="flex min-w-0 flex-col gap-2"
        tabIndex={-1}
        data-invalid={categoryError ? "" : undefined}
        aria-describedby={categoryError ? categoryErrorId : undefined}
      >
        <legend className="mb-2 font-medium">{t("categories")}</legend>
        <div className="flex flex-wrap gap-2">
          {categories.map(({ id, name }) => (
            <label
              key={id}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 has-checked:border-cocoa has-checked:bg-sand"
            >
              <input
                type="checkbox"
                name="categoryIds"
                value={id}
                className="size-4 accent-cocoa"
                checked={values.categoryIds.includes(id)}
                onChange={(event) =>
                  onChange({
                    categoryIds: event.target.checked
                      ? [...values.categoryIds, id]
                      : values.categoryIds.filter((other) => other !== id),
                  })
                }
              />
              {name}
            </label>
          ))}
        </div>
        {categoryError && <FieldError id={categoryErrorId}>{categoryError}</FieldError>}
      </fieldset>

      <TextAreaField
        label={t("bioAr")}
        hint={t("bioHint")}
        name="bioAr"
        lang="ar"
        dir="rtl"
        maxLength={limits.bio}
        value={values.bioAr}
        error={errorOf("bioAr")}
        onChange={(event) => onChange({ bioAr: event.target.value })}
      />
      <TextAreaField
        label={t("bioEn")}
        name="bioEn"
        lang="en"
        dir="ltr"
        maxLength={limits.bio}
        value={values.bioEn}
        error={errorOf("bioEn")}
        onChange={(event) => onChange({ bioEn: event.target.value })}
      />
    </>
  );
}
