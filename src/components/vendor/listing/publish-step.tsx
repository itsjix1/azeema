"use client";

import { useState, useTransition, type ReactNode } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { setListingActive } from "@/app/[locale]/vendor/actions";
import { withLocale } from "@/lib/paths";
import { vendorImageUrl } from "@/lib/vendor-images/storage";
import type { Lookups } from "@/lib/vendor/load";
import { sections, type ListingValues, type Section } from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Notice } from "../../ui/notice";
import type { ActionError } from "./section-form";
import { SectionSummary } from "./section-summary";

type PublishStepProps = {
  values: ListingValues;
  lookups: Lookups;
  photos: { images: string[]; isUploading: boolean };
  onEdit: (step: Section | "photos") => void;
  backButton: ReactNode;
};

/** A summary of the whole listing, and the button that publishes it. */
export function PublishStep({ values, lookups, photos, onEdit, backButton }: PublishStepProps) {
  const t = useTranslations("Listing");
  const tImages = useTranslations("VendorImages");
  const locale = useLocale();
  const [error, setError] = useState<ActionError | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  function publish() {
    setError(null);
    startTransition(async () => {
      let result: ActionError | null;
      try {
        result = (await setListingActive(true)).error;
      } catch {
        result = "network";
      }
      if (result === null) window.location.assign(withLocale("/dashboard", locale));
      startTransition(() => {
        setError(result);
        setIsDone(result === null);
      });
    });
  }

  return (
    <>
      <p>{t("publishText")}</p>
      {sections.map((section) => (
        <Card key={section} className="flex flex-col gap-4 p-5">
          <SummaryHeader title={t(`steps.${section}`)} onEdit={() => onEdit(section)} />
          <SectionSummary section={section} values={values} lookups={lookups} />
        </Card>
      ))}
      <Card className="flex flex-col gap-4 p-5">
        <SummaryHeader title={t("steps.photos")} onEdit={() => onEdit("photos")} />
        {photos.images.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2">
            {photos.images.map((path, index) => (
              <li key={path} className="relative aspect-4/3 overflow-hidden rounded-xl bg-blush">
                <Image
                  src={vendorImageUrl(path)}
                  alt={tImages("imageAlt", { number: String(index + 1) })}
                  fill
                  unoptimized
                  className="object-cover"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("notAdded")}</p>
        )}
      </Card>

      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <p role="status" className="text-sm text-muted empty:hidden">
        {photos.isUploading && t("waitForPhotos")}
      </p>
      <div className="flex flex-wrap justify-between gap-3">
        {backButton}
        <Button
          className="ms-auto"
          disabled={isPending || isDone || photos.isUploading}
          onClick={publish}
        >
          {isPending || isDone ? t("saving") : t("publish")}
        </Button>
      </div>
    </>
  );
}

function SummaryHeader({ title, onEdit }: { title: string; onEdit: () => void }) {
  const t = useTranslations("Listing");
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-lg font-bold">{title}</h3>
      <Button
        size="sm"
        variant="secondary"
        aria-label={t("editSection", { section: title })}
        onClick={onEdit}
      >
        {t("edit")}
      </Button>
    </div>
  );
}
