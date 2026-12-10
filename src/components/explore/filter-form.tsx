"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import {
  explorePath,
  parseBudget,
  sorts,
  type Filters,
  type Place,
} from "@/lib/explore/query";
import { Button } from "../ui/button";
import { Field, SelectField } from "../ui/field";

type FilterFormProps = { place: Place; category: string | null; filters: Filters };

const toggles = [
  { name: "verified", key: "verifiedOnly" },
  { name: "rating", key: "topRated" },
] as const;

/** Changes to the order and to the checkboxes apply at once. */
export function FilterForm({ place, category, filters }: FilterFormProps) {
  const t = useTranslations("Explore");
  const router = useRouter();
  const applied = {
    sort: filters.sort,
    verifiedOnly: filters.verifiedOnly,
    topRated: filters.topRated,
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
      topRated: next.topRated,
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
        {sorts.map((sort) => (
          <option key={sort} value={sort}>
            {t(`sortBy.${sort}`)}
          </option>
        ))}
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
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {toggles.map(({ name, key }) => (
          <label
            key={key}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 has-checked:border-cocoa has-checked:bg-sand"
          >
            <input
              type="checkbox"
              name={name}
              className="size-4 accent-cocoa"
              checked={values[key]}
              onChange={(event) => apply({ [key]: event.target.checked })}
            />
            {t(key)}
          </label>
        ))}
      </div>
    </form>
  );
}
