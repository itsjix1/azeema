"use client";

import { useId, useState } from "react";
import { LocateFixed, MapPin, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import type { Lookups } from "@/lib/vendor/load";
import { limits, type ListingValues } from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { Field, FieldError, SelectField } from "../../ui/field";
import { useFieldError, type SectionFieldsProps } from "./use-field-error";

const LocationMap = dynamic(() => import("./location-map"), {
  ssr: false,
  loading: () => <div className="size-full bg-sand" />,
});

type Props = SectionFieldsProps<ListingValues["location"]> & { cities: Lookups["cities"] };

export function LocationFields({ values, errors, onChange, cities }: Props) {
  const t = useTranslations("Listing");
  const errorOf = useFieldError(errors);
  const id = useId();
  const [isLocating, setIsLocating] = useState(false);
  const [locatingError, setLocatingError] = useState<"denied" | "unavailable" | null>(null);
  const [mapFailed, setMapFailed] = useState(false);

  const city = cities.find((item) => item.id === values.cityId) ?? null;
  const pinError = errorOf("location");
  const radius = t("radiusValue", { km: String(values.radiusKm) });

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
        onChange({ location: { lat: coords.latitude, lng: coords.longitude } });
      },
      (error) => {
        setIsLocating(false);
        setLocatingError(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  return (
    <>
      <SelectField
        label={t("city")}
        name="cityId"
        value={values.cityId}
        error={errorOf("cityId")}
        // A pin placed for another city would be in the wrong place.
        onChange={(event) => onChange({ cityId: event.target.value, location: null })}
      >
        <option value="">{t("chooseCity")}</option>
        {cities.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>

      <Field
        label={t("areaLabel")}
        hint={t("areaLabelHint")}
        name="areaLabel"
        dir="auto"
        maxLength={limits.areaLabel}
        value={values.areaLabel}
        error={errorOf("areaLabel")}
        onChange={(event) => onChange({ areaLabel: event.target.value })}
      />

      <div
        role="group"
        aria-labelledby={`${id}-map`}
        aria-describedby={`${id}-hint${pinError ? ` ${id}-error` : ""}`}
        tabIndex={-1}
        data-invalid={pinError ? "" : undefined}
        className="flex flex-col gap-3"
      >
        <p id={`${id}-map`} className="font-medium">
          {t("map.label")}
        </p>
        <p className="flex gap-2 rounded-xl bg-success-bg px-4 py-3 text-success">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
          {t("map.privacy")}
        </p>
        <p id={`${id}-hint`} className="text-sm text-muted">
          {t("map.hint")}
        </p>
        <Button variant="secondary" onClick={locate} disabled={isLocating} className="self-start">
          <LocateFixed aria-hidden className="size-5" />
          {isLocating ? t("map.locating") : t("map.useMyLocation")}
        </Button>
        {locatingError && (
          <p role="alert" className="text-sm text-danger">
            {t(`map.${locatingError}`)}
          </p>
        )}

        {mapFailed ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-line p-4">
            <p>{t("map.failed")}</p>
            {city && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onChange({ location: { lat: city.lat, lng: city.lng } })}
              >
                {t("map.useCityCentre")}
              </Button>
            )}
          </div>
        ) : (
          <div className="relative isolate h-80 overflow-hidden rounded-xl border border-line-strong">
            <LocationMap
              pin={values.location}
              city={city}
              onPick={(location) => onChange({ location })}
              onFail={() => setMapFailed(true)}
            />
          </div>
        )}
        <p role="status" className="flex min-h-6 items-center gap-2 text-sm">
          {values.location && (
            <>
              <MapPin aria-hidden className="size-4 text-cocoa" />
              {t("map.placed")}
            </>
          )}
        </p>
        {pinError && <FieldError id={`${id}-error`}>{pinError}</FieldError>}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor={`${id}-radius`} className="font-medium">
            {t("radius")}
          </label>
          <output htmlFor={`${id}-radius`} className="font-medium text-cocoa">
            {radius}
          </output>
        </div>
        <input
          id={`${id}-radius`}
          type="range"
          name="radiusKm"
          min={limits.minRadiusKm}
          max={limits.maxRadiusKm}
          step={1}
          value={values.radiusKm}
          aria-valuetext={radius}
          aria-describedby={`${id}-radius-hint`}
          className="min-h-11 w-full accent-cocoa"
          onChange={(event) => onChange({ radiusKm: Number(event.target.value) })}
        />
        <p id={`${id}-radius-hint`} className="text-sm text-muted">
          {t("radiusHint")}
        </p>
        {errors.radiusKm && <FieldError>{errorOf("radiusKm")}</FieldError>}
      </div>
    </>
  );
}
