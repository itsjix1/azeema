import type { Formats } from "next-intl";

// Arabic may default to Arabic-Indic digits, depending on the runtime. Always
// format numbers and dates with one of these named formats so that both locales
// show Western digits (0-9).
export const formats = {
  number: {
    integer: { maximumFractionDigits: 0, numberingSystem: "latn" },
    decimal: { maximumFractionDigits: 2, numberingSystem: "latn" },
  },
  dateTime: {
    short: {
      day: "numeric",
      month: "short",
      year: "numeric",
      numberingSystem: "latn",
    },
    withTime: {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      numberingSystem: "latn",
    },
  },
} satisfies Formats;
