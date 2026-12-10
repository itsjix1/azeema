"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { createListing, saveSection } from "@/app/[locale]/vendor/actions";
import { withLocale } from "@/lib/paths";
import type { Lookups } from "@/lib/vendor/load";
import {
  emptyListing,
  isSectionValid,
  sections,
  type ListingValues,
  type Section,
} from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { ImageUploader } from "../image-uploader";
import { PublishStep } from "./publish-step";
import { SectionForm, type ActionError } from "./section-form";

const steps = [...sections, "photos", "publish"] as const;
type Step = (typeof steps)[number];
const isSection = (step: Step): step is Section => step !== "photos" && step !== "publish";

type WizardProps = {
  userId: string;
  lookups: Lookups;
  /** The vendor, if it has already been created but not published. */
  vendor?: { id: string; values: ListingValues; images: string[] };
};

/** Creates a listing step by step. The step is kept in the address, so that
 *  the browser's back button goes to the previous one. */
export function Wizard(props: WizardProps) {
  // What was entered is kept in the browser, which the server cannot read.
  const isInBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return isInBrowser ? <WizardSteps {...props} /> : <div className="min-h-96" />;
}

function WizardSteps({ userId, lookups, vendor }: WizardProps) {
  const t = useTranslations("Listing");
  const locale = useLocale();
  const requestedStep = useSearchParams().get("step");

  const [draftKey] = useState(`listing-draft-1:${userId}`);
  const [values, setValues] = useState(() => vendor?.values ?? readDraft(draftKey));
  const [vendorId, setVendorId] = useState(vendor?.id ?? null);
  const [photos, setPhotos] = useState({ images: vendor?.images ?? [], isUploading: false });
  const progress = useRef<HTMLDivElement>(null);

  // The draft lasts until the vendor exists.
  useEffect(() => {
    if (vendorId) removeDraft(draftKey);
    else writeDraft(draftKey, values);
  }, [draftKey, values, vendorId]);

  // Until then, no step can be reached before the ones leading to it are done.
  let lastIndex = steps.length - 1;
  if (!vendorId) {
    const firstInvalid = sections.findIndex((section) => !isSectionValid(section, values[section]));
    lastIndex = firstInvalid === -1 ? sections.length - 1 : firstInvalid;
  }
  const requestedIndex = Math.max(0, steps.findIndex((step) => step === requestedStep));
  const index = Math.min(requestedIndex, lastIndex);
  const step = steps[index];

  // Otherwise the wizard would jump to the requested step by itself, as soon as
  // the fields leading to it become valid.
  useEffect(() => {
    if (requestedStep !== step) window.history.replaceState(null, "", `?step=${step}`);
  }, [requestedStep, step]);

  const shownIndex = useRef(index);
  useEffect(() => {
    if (shownIndex.current === index) return;
    shownIndex.current = index;
    window.scrollTo(0, 0);
    progress.current?.focus({ preventScroll: true });
  }, [index]);

  const goTo = useCallback((target: Step) => {
    window.history.pushState(null, "", `?step=${target}`);
  }, []);

  async function submitSection(section: Section): Promise<ActionError | null> {
    if (vendorId) {
      const { error } = await saveSection(section, values[section]);
      if (error) return error;
    } else if (section === sections[sections.length - 1]) {
      const result = await createListing(values);
      if (result.error === "alreadyListed") {
        removeDraft(draftKey);
        window.location.assign(withLocale("/dashboard", locale));
        return null;
      }
      if (result.error !== null) return result.error;
      setVendorId(result.vendorId);
    }
    goTo(steps[steps.indexOf(section) + 1]);
    return null;
  }

  const backButton = index > 0 && (
    <Button variant="secondary" onClick={() => goTo(steps[index - 1])}>
      {t("back")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <div ref={progress} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <h2 className="text-lg font-bold">
          {t("progress", {
            step: String(index + 1),
            total: String(steps.length),
            title: t(`steps.${step}`),
          })}
        </h2>
        <div aria-hidden className="flex gap-1.5">
          {steps.map((item, position) => (
            <span
              key={item}
              className={`h-1.5 flex-1 rounded-full ${position <= index ? "bg-cocoa" : "bg-line"}`}
            />
          ))}
        </div>
      </div>

      {isSection(step) && (
        <SectionForm
          key={step}
          section={step}
          values={values}
          onChange={setValues}
          lookups={lookups}
          onSubmit={() => submitSection(step)}
          submitLabel={t("next")}
          otherButton={backButton}
        />
      )}

      {/* Stays on the page in the other steps, so that uploads go on. */}
      {vendorId && (
        <div hidden={step !== "photos"}>
          <ImageUploader
            vendorId={vendorId}
            initialImages={vendor?.images ?? []}
            onChange={setPhotos}
          />
        </div>
      )}
      {step === "photos" && (
        <div className="flex flex-wrap justify-between gap-3">
          {backButton}
          <Button className="ms-auto" onClick={() => goTo("publish")}>
            {t("next")}
          </Button>
        </div>
      )}
      {step === "publish" && (
        <PublishStep
          values={values}
          lookups={lookups}
          photos={photos}
          onEdit={goTo}
          backButton={backButton}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The draft, kept until the tab is closed. Browsers may refuse access to it.
// ---------------------------------------------------------------------------
function readDraft(key: string): ListingValues {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (draft) return draft;
  } catch {}
  return emptyListing;
}

function writeDraft(key: string, values: ListingValues) {
  try {
    sessionStorage.setItem(key, JSON.stringify(values));
  } catch {}
}

function removeDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}
