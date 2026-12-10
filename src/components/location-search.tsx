"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { LocateFixed, MapPin, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { Named } from "@/lib/explore/data";
import { explorePath, matchesCity, roundCoordinates, type Place } from "@/lib/explore/query";
import { savePlace } from "@/lib/explore/save-place";
import { Button } from "./ui/button";

type LocationSearchProps = {
  cities: Named[];
  /** The place chosen so far. */
  place: Place | null;
  /**
   * With the results of a search, to show them for another place as soon as it
   * is chosen. Without, there is a search button.
   */
  results?: { category: string | null };
};

const keyOf = (place: Place | null) => place && explorePath(place);

/** Where to search: a city from a list, or the visitor's location. */
export function LocationSearch({ cities, place: initialPlace, results }: LocationSearchProps) {
  const t = useTranslations("Explore");
  const tHome = useTranslations("Home");
  const locale = useLocale() as AppLocale;
  const otherLocale = locale === "ar" ? "en" : "ar";
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  const [place, setPlace] = useState(initialPlace);
  const [lastKey, setLastKey] = useState(keyOf(initialPlace));
  /** What is typed, or null while nothing is. */
  const [typed, setTyped] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [isLocating, setIsLocating] = useState(false);
  const [locatingError, setLocatingError] = useState<"denied" | "unavailable" | null>(null);

  if (keyOf(initialPlace) !== lastKey) {
    setLastKey(keyOf(initialPlace));
    setPlace(initialPlace);
  }

  const options = typed ? cities.filter((city) => matchesCity(typed, city)) : cities;
  const placeName =
    place?.kind === "near"
      ? t("myLocation")
      : (cities.find(({ slug }) => slug === place?.slug)?.[locale] ?? "");

  function close() {
    setIsOpen(false);
    setTyped(null);
    setActive(-1);
  }

  function choose(choice: Place) {
    close();
    setLocatingError(null);
    setPlace(choice);
    savePlace(choice);
    if (results) router.push(explorePath(choice, results.category));
    else router.refresh(); // for the links of the page
  }

  function search() {
    if (place) router.push(explorePath(place));
    else {
      input.current?.focus();
      setIsOpen(true);
    }
  }

  function locate() {
    setLocatingError(null);
    if (!navigator.geolocation) {
      setLocatingError("unavailable");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocating(false);
        choose({
          kind: "near",
          ...roundCoordinates({ lat: coords.latitude, lng: coords.longitude }),
        });
      },
      (error) => {
        setIsLocating(false);
        setLocatingError(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
      },
      { timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  }

  function moveTo(index: number) {
    const position = (index + options.length) % options.length;
    setActive(position);
    document.getElementById(`${id}-${options[position].slug}`)?.scrollIntoView({ block: "nearest" });
  }

  function handleKey(event: KeyboardEvent) {
    // While an input method is composing, the keys are its own.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      else if (options.length > 0) {
        if (event.key === "ArrowDown") moveTo(active + 1);
        else moveTo(active < 0 ? -1 : active - 1);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = isOpen ? options[active] : undefined;
      if (option) choose({ kind: "city", slug: option.slug });
      else if (!results && !typed) search();
    } else if (event.key === "Escape") close();
  }

  return (
    <div className="flex w-full max-w-xl flex-col items-center gap-1">
      <div
        role="search"
        className="relative flex w-full items-center gap-2 rounded-full border border-line-strong bg-cream p-1.5 ps-4 focus-within:border-cocoa"
      >
        <MapPin aria-hidden className="size-5 shrink-0 text-cocoa" />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={t("location")}
          aria-expanded={isOpen}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            isOpen && options[active] ? `${id}-${options[active].slug}` : undefined
          }
          autoComplete="off"
          placeholder={results ? t("locationPlaceholder") : tHome("searchPlaceholder")}
          className="min-h-11 min-w-0 flex-1 rounded-full bg-transparent px-2 placeholder:text-muted"
          value={typed ?? placeName}
          onFocus={(event) => event.target.select()}
          onClick={() => setIsOpen(true)}
          onBlur={close}
          onChange={(event) => {
            setTyped(event.target.value);
            setIsOpen(true);
            setActive(event.target.value ? 0 : -1);
          }}
          onKeyDown={handleKey}
        />
        {!results && (
          <Button aria-label={tHome("searchButton")} className="max-sm:px-3" onClick={search}>
            <Search aria-hidden className="size-5" />
            <span className="max-sm:hidden">{tHome("searchButton")}</span>
          </Button>
        )}
        <div
          className={`absolute inset-x-0 top-full z-10 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-line-strong bg-cream p-1.5 text-start ${isOpen ? "" : "hidden"}`}
          // Keeps the focus in the input, which closes the list when it loses it.
          onMouseDown={(event) => event.preventDefault()}
        >
          <ul id={`${id}-list`} role="listbox" aria-label={t("location")}>
            {options.map((city, index) => (
              <li
                key={city.slug}
                id={`${id}-${city.slug}`}
                role="option"
                aria-selected={index === active}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 hover:bg-sand aria-selected:bg-sand"
                onClick={() => choose({ kind: "city", slug: city.slug })}
              >
                <span>{city[locale]}</span>
                <span lang={otherLocale} className="text-sm text-muted">
                  {city[otherLocale]}
                </span>
              </li>
            ))}
          </ul>
          <p role="status" className="px-3 text-muted">
            {isOpen && options.length === 0 && t("noCity")}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={isLocating}
        onClick={locate}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium text-cocoa underline-offset-4 hover:underline disabled:cursor-wait"
      >
        <LocateFixed aria-hidden className="size-5" />
        {isLocating ? t("locating") : t("useMyLocation")}
      </button>
      {locatingError && (
        <p role="alert" className="text-sm text-danger">
          {t(locatingError)}
        </p>
      )}
    </div>
  );
}
