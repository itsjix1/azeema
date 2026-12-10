import { useLocale, useTranslations } from "next-intl";
import { localeDirection, type AppLocale } from "@/i18n/routing";
import type { ListingValues } from "@/lib/vendor/validation";
import { Field } from "../../ui/field";
import { useFieldError, type SectionFieldsProps } from "./use-field-error";

type Values = ListingValues["contact"];

export function ContactFields({ values, errors, onChange }: SectionFieldsProps<Values>) {
  const t = useTranslations("Listing");
  const errorOf = useFieldError(errors);
  const direction = localeDirection[useLocale() as AppLocale];

  const phoneFields = (
    codeField: "countryCode" | "whatsappCountryCode",
    field: "phone" | "whatsapp",
  ) => (
    // The code is left of the number in both languages, as it is written.
    <div dir="ltr" className="grid grid-cols-[6rem_1fr] items-start gap-3">
      <div dir={direction}>
        <Field
          dir="ltr"
          label={t("countryCode")}
          name={codeField}
          type="tel"
          autoComplete={field === "phone" ? "tel-country-code" : "off"}
          maxLength={6}
          className="px-3"
          value={values[codeField]}
          error={errorOf(codeField)}
          onChange={(event) => onChange({ [codeField]: event.target.value })}
        />
      </div>
      <div dir={direction}>
        <Field
          dir="ltr"
          label={t(field)}
          name={field}
          type="tel"
          autoComplete={field === "phone" ? "tel-national" : "off"}
          maxLength={30}
          placeholder="770 123 4567"
          value={values[field]}
          error={errorOf(field)}
          onChange={(event) => onChange({ [field]: event.target.value })}
        />
      </div>
    </div>
  );

  return (
    <>
      {phoneFields("countryCode", "phone")}
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="whatsappSame"
          className="size-5 accent-cocoa"
          checked={values.whatsappSame}
          onChange={(event) => onChange({ whatsappSame: event.target.checked })}
        />
        {t("whatsappSame")}
      </label>
      {!values.whatsappSame && phoneFields("whatsappCountryCode", "whatsapp")}
      <Field
        label={t("instagram")}
        hint={t("instagramHint")}
        name="instagram"
        dir="ltr"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={200}
        value={values.instagram}
        error={errorOf("instagram")}
        onChange={(event) => onChange({ instagram: event.target.value })}
      />
    </>
  );
}
