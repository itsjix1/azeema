import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { formats } from "./formats";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale: override }) => {
  const locale = override ?? (await localeParam());
  if (!hasLocale(routing.locales, locale)) notFound();

  return {
    locale,
    formats,
    timeZone: "Asia/Baghdad",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
