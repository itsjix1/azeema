import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { withLocale } from "@/lib/paths";
import { Button } from "../ui/button";
import { Field, SelectField } from "../ui/field";
import { Notice } from "../ui/notice";
import { TextLink } from "../ui/text-link";

// Parts that several pages of the admin panel have.

/** What was loaded, or null if that failed. */
export async function orNull<T>(loading: Promise<T>): Promise<T | null> {
  try {
    return await loading;
  } catch (error) {
    console.error("The admin panel could not load its data", error);
    return null;
  }
}

export async function LoadError() {
  const t = await getTranslations("Admin");
  return <Notice tone="error">{t("loadError")}</Notice>;
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="font-display text-3xl font-bold">{children}</h1>;
}

const tones = {
  good: "bg-verified-bg text-verified",
  bad: "bg-danger-bg text-danger",
  neutral: "bg-line text-espresso",
};

export function Tag({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-sm font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

type ListSearchProps = {
  path: string;
  label: string;
  search: string;
  filter: string | null;
  filters: { value: string; label: string }[];
};

/** Works without JavaScript: it leads to the same page with another query. */
export function ListSearch({ path, label, search, filter, filters }: ListSearchProps) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  return (
    <form
      // Makes it show the query it leads to.
      key={`${search} ${filter}`}
      role="search"
      action={withLocale(path, locale)}
      className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]"
    >
      <Field label={label} name="q" type="search" dir="auto" defaultValue={search} />
      <SelectField label={t("show")} name="filter" defaultValue={filter ?? ""}>
        <option value="">{t("all")}</option>
        {filters.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </SelectField>
      <Button type="submit">{t("search")}</Button>
    </form>
  );
}

type PagesProps = {
  path: string;
  query?: Record<string, string | null>;
  page: number;
  hasMore: boolean;
};

/** Links to the previous and next page of a list. */
export function Pages({ path, query = {}, page, hasMore }: PagesProps) {
  const t = useTranslations("Admin");
  const linkTo = (number: number) => {
    const entries = Object.entries(query).filter((entry): entry is [string, string] => !!entry[1]);
    const params = new URLSearchParams(entries);
    if (number > 1) params.set("page", String(number));
    return params.size > 0 ? `${path}?${params}` : path;
  };
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label={t("pagesLabel")} className="flex justify-between gap-4">
      {page > 1 ? (
        <TextLink href={linkTo(page - 1)} prefetch={false}>
          {t("previous")}
        </TextLink>
      ) : (
        <span />
      )}
      {hasMore && (
        <TextLink href={linkTo(page + 1)} prefetch={false}>
          {t("next")}
        </TextLink>
      )}
    </nav>
  );
}
