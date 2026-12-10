import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { currencies, limits, type ListingValues, type PackageValues } from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { Field, SelectField, TextAreaField } from "../../ui/field";
import { useFieldError, type SectionFieldsProps } from "./use-field-error";

export function PricesFields({
  values,
  errors,
  onChange,
}: SectionFieldsProps<ListingValues["prices"]>) {
  const t = useTranslations("Listing");
  const errorOf = useFieldError(errors);
  const { packages } = values;

  function changePackage(id: string, changes: Partial<PackageValues>) {
    onChange({
      packages: packages.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    });
  }

  function movePackage(index: number, offset: 1 | -1) {
    const next = [...packages];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange({ packages: next });
  }

  function addPackage() {
    const item: PackageValues = {
      id: crypto.randomUUID(),
      titleAr: "",
      titleEn: "",
      onRequest: false,
      price: "",
      description: "",
    };
    onChange({ packages: [...packages, item] });
  }

  const iconButton =
    "flex size-11 cursor-pointer items-center justify-center rounded-full text-cocoa hover:bg-sand disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <>
      <SelectField
        label={t("currency")}
        name="currency"
        value={values.currency}
        error={errorOf("currency")}
        onChange={(event) => onChange({ currency: event.target.value })}
      >
        {currencies.map((currency) => (
          <option key={currency} value={currency}>
            {t(`currencies.${currency}`)}
          </option>
        ))}
      </SelectField>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field
          label={t("priceMin")}
          name="priceMin"
          inputMode="numeric"
          dir="ltr"
          value={values.priceMin}
          error={errorOf("priceMin")}
          onChange={(event) => onChange({ priceMin: event.target.value })}
        />
        <Field
          label={t("priceMax")}
          name="priceMax"
          inputMode="numeric"
          dir="ltr"
          value={values.priceMax}
          error={errorOf("priceMax")}
          onChange={(event) => onChange({ priceMax: event.target.value })}
        />
      </div>
      <p className="-mt-3 text-sm text-muted">{t("pricesHint")}</p>
      <Field
        label={t("priceNote")}
        hint={t("priceNoteHint")}
        name="priceNote"
        dir="auto"
        maxLength={limits.priceNote}
        value={values.priceNote}
        error={errorOf("priceNote")}
        onChange={(event) => onChange({ priceNote: event.target.value })}
      />

      <div className="flex flex-col gap-4">
        <div>
          <h3 className="text-lg font-bold">{t("packages")}</h3>
          <p className="text-sm text-muted">{t("packagesHint")}</p>
        </div>
        {packages.map((item, index) => {
          const number = String(index + 1);
          return (
            <fieldset
              key={item.id}
              className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line p-4"
            >
              <legend className="px-1 font-medium">{t("packageNumber", { number })}</legend>
              <Field
                label={t("packageTitleAr")}
                hint={t("packageTitleHint")}
                name="packageTitleAr"
                lang="ar"
                dir="rtl"
                maxLength={limits.packageTitle}
                value={item.titleAr}
                error={errorOf(`packages.${index}.titleAr`)}
                onChange={(event) => changePackage(item.id, { titleAr: event.target.value })}
              />
              <Field
                label={t("packageTitleEn")}
                name="packageTitleEn"
                lang="en"
                dir="ltr"
                maxLength={limits.packageTitle}
                value={item.titleEn}
                error={errorOf(`packages.${index}.titleEn`)}
                onChange={(event) => changePackage(item.id, { titleEn: event.target.value })}
              />
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  name="packageOnRequest"
                  className="size-5 accent-cocoa"
                  checked={item.onRequest}
                  onChange={(event) =>
                    changePackage(item.id, { onRequest: event.target.checked, price: "" })
                  }
                />
                {t("onRequest")}
              </label>
              {!item.onRequest && (
                <Field
                  label={t("packagePrice")}
                  name="packagePrice"
                  inputMode="numeric"
                  dir="ltr"
                  value={item.price}
                  error={errorOf(`packages.${index}.price`)}
                  onChange={(event) => changePackage(item.id, { price: event.target.value })}
                />
              )}
              <TextAreaField
                label={t("packageDescription")}
                name="packageDescription"
                dir="auto"
                rows={3}
                maxLength={limits.packageDescription}
                value={item.description}
                error={errorOf(`packages.${index}.description`)}
                onChange={(event) => changePackage(item.id, { description: event.target.value })}
              />
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  className="me-auto"
                  aria-label={t("removePackageNumber", { number })}
                  onClick={() =>
                    onChange({ packages: packages.filter((other) => other.id !== item.id) })
                  }
                >
                  <Trash2 aria-hidden className="size-4" />
                  {t("removePackage")}
                </Button>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t("movePackageUp", { number })}
                  disabled={index === 0}
                  onClick={() => movePackage(index, -1)}
                >
                  <ArrowUp aria-hidden className="size-5" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t("movePackageDown", { number })}
                  disabled={index === packages.length - 1}
                  onClick={() => movePackage(index, 1)}
                >
                  <ArrowDown aria-hidden className="size-5" />
                </button>
              </div>
            </fieldset>
          );
        })}
        {packages.length < limits.packages && (
          <Button variant="secondary" className="self-start" onClick={addPackage}>
            <Plus aria-hidden className="size-5" />
            {t("addPackage")}
          </Button>
        )}
      </div>
    </>
  );
}
