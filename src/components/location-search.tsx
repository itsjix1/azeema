import { MapPin, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "./ui/button";

// Visual only for now: a plain div, so that pressing Enter submits nothing.
export function LocationSearch() {
  const t = useTranslations("Home");

  return (
    <div
      role="search"
      className="flex w-full max-w-xl items-center gap-2 rounded-full border border-line-strong bg-cream p-1.5 ps-4 focus-within:border-cocoa"
    >
      <MapPin aria-hidden className="size-5 shrink-0 text-cocoa" />
      <input
        type="text"
        aria-label={t("searchLabel")}
        placeholder={t("searchPlaceholder")}
        className="min-h-11 min-w-0 flex-1 rounded-full bg-transparent px-2 placeholder:text-muted"
      />
      <Button aria-label={t("searchButton")} className="max-sm:px-3">
        <Search aria-hidden className="size-5" />
        <span className="max-sm:hidden">{t("searchButton")}</span>
      </Button>
    </div>
  );
}
