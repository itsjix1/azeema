"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { explorePath, parseBudget, type Filters, type Place } from "@/lib/explore/query";
import { Button } from "../ui/button";
import { Field, SelectField } from "../ui/field";

type FilterFormProps = { place: Place; category: string | null; filters: Filters };

/** Changes to the order and to "verified only" apply at once. */
export function FilterForm({ place, category, filters }: FilterFormProps) {
  const t = useTranslations("Explore");
  const router = useRouter();
  const applied = {
    sort: filters.sort,
    verifiedOnly: filters.verifiedOnly,
    budget: filters.maxBudget?.toString() ?? "",
  };
  const [values, setValues] = useState(applied);

  // After going back, or clearing the filters.
  const key = JSON.stringify(applied);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setValues(applied);
  }

  function apply(changed: Partial<typeof values> = {}) {
    const next = { ...values, ...changed };
    const maxBudget = parseBudget(next.budget);
    setValues({ ...next, budget: maxBudget?.toString() ?? "" });
    const path = explorePath(place, category, {
      radiusKm: filters.radiusKm,
      sort: next.sort,
      verifiedOnly: next.verifiedOnly,
      maxBudget,
    });
    router.push(path, { scroll: false });
  }

  return (
    <form
      aria-label={t("filters")}
      className="grid items-end gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <SelectField
        label={t("sort")}
        name="sort"
        value={values.sort}
        onChange={(event) => apply({ sort: event.target.value as Filters["sort"] })}
      >
        <option value="distance">{t("sortDistance")}</option>
        <option value="price">{t("sortPrice")}</option>
      </SelectField>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            label={t("maxBudget")}
            name="budget"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            maxLength={15}
            value={values.budget}
            onChange={(event) => setValues({ ...values, budget: event.target.value })}
          />
        </div>
        <Button type="submit" variant="secondary" className="min-h-12 px-4">
          {t("apply")}
        </Button>
      </div>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 justify-self-start rounded-full border border-line-strong px-4 has-checked:border-cocoa has-checked:bg-sand">
        <input
          type="checkbox"
          name="verified"
          className="size-4 accent-cocoa"
          checked={values.verifiedOnly}
          onChange={(event) => apply({ verifiedOnly: event.target.checked })}
        />
        {t("verifiedOnly")}
      </label>
    </form>
  );
}
