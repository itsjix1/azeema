"use client";

import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { saveSection, setListingActive } from "@/app/[locale]/vendor/actions";
import type { Ban, Lookups, OwnVendor } from "@/lib/vendor/load";
import { sections, type ListingValues, type Section } from "@/lib/vendor/validation";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Notice } from "../../ui/notice";
import { TextLink } from "../../ui/text-link";
import { ImageUploader } from "../image-uploader";
import { SectionForm, type ActionError } from "./section-form";
import { SectionSummary } from "./section-summary";

type DashboardProps = { vendor: OwnVendor; ban: Ban; lookups: Lookups };

/** Where the owner of a listing manages it. */
export function Dashboard({ vendor, ban, lookups }: DashboardProps) {
  const t = useTranslations("Listing");

  return (
    <>
      {ban.isBanned && <BlockedNotice kind="banned" reason={ban.reason} />}
      {vendor.isSuspended && <BlockedNotice kind="suspended" reason={vendor.suspendedReason} />}
      <StatusCard vendor={vendor} isBlocked={ban.isBanned || vendor.isSuspended} />
      {sections.map((section) => (
        <EditableSection
          key={section}
          section={section}
          title={t(`steps.${section}`)}
          values={vendor.values}
          lookups={lookups}
        />
      ))}
      <Card className="p-5">
        <ImageUploader vendorId={vendor.id} initialImages={vendor.images} />
      </Card>
    </>
  );
}

export function BlockedNotice({
  kind,
  reason,
}: {
  kind: "banned" | "suspended" | "bannedNew";
  reason: string | null;
}) {
  const t = useTranslations("Listing.blocked");
  return (
    <Notice tone="error">
      {t(kind)}
      {reason && (
        <span className="mt-1 block">
          {t("reason")} <bdi>{reason}</bdi>
        </span>
      )}
    </Notice>
  );
}

function StatusCard({ vendor, isBlocked }: { vendor: OwnVendor; isBlocked: boolean }) {
  const t = useTranslations("Listing");
  const router = useRouter();
  const [isActive, setIsActive] = useState(vendor.isActive);
  const [error, setError] = useState<ActionError | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    setError(null);
    startTransition(async () => {
      let result: ActionError | null;
      try {
        result = (await setListingActive(!isActive)).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        if (result) setError(result);
        else setIsActive(!isActive);
        router.refresh();
      });
    });
  }

  const status = isBlocked ? "blocked" : isActive ? "live" : "hidden";
  return (
    <Card tone="sand" className="flex flex-col items-start gap-4 p-5">
      <div>
        <h2 className="text-xl font-bold wrap-anywhere">
          <bdi>{vendor.values.basics.businessName}</bdi>
        </h2>
        <p role="status">{t(`status.${status}`)}</p>
      </div>
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button variant={isActive ? "secondary" : "primary"} disabled={isPending} onClick={toggle}>
          {isPending ? t("saving") : t(isActive ? "pause" : "unpause")}
        </Button>
        <TextLink href={`/vendors/${vendor.slug}`} prefetch={false}>
          {t("publicPage")}
          <ExternalLink aria-hidden className="ms-1.5 size-4 rtl:-scale-x-100" />
        </TextLink>
      </div>
    </Card>
  );
}

type EditableSectionProps = {
  section: Section;
  title: string;
  values: ListingValues;
  lookups: Lookups;
};

function EditableSection({ section, title, values, lookups }: EditableSectionProps) {
  const t = useTranslations("Listing");
  const router = useRouter();
  const [saved, setSaved] = useState(values);
  // What is being entered, while editing.
  const [draft, setDraft] = useState<ListingValues | null>(null);
  const [isJustSaved, setIsJustSaved] = useState(false);

  return (
    <Card className="flex flex-col gap-5 p-5">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {!draft && (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t("editSection", { section: title })}
            onClick={() => {
              setDraft(saved);
              setIsJustSaved(false);
            }}
          >
            {t("edit")}
          </Button>
        )}
      </div>
      {isJustSaved && <Notice tone="success">{t("saved")}</Notice>}
      {draft ? (
        <SectionForm
          section={section}
          values={draft}
          onChange={setDraft}
          lookups={lookups}
          submitLabel={t("save")}
          otherButton={
            <Button variant="secondary" onClick={() => setDraft(null)}>
              {t("cancel")}
            </Button>
          }
          onSubmit={async () => {
            const { error } = await saveSection(section, draft[section]);
            if (error) return error;
            setSaved(draft);
            setDraft(null);
            setIsJustSaved(true);
            router.refresh();
            return null;
          }}
        />
      ) : (
        <SectionSummary section={section} values={saved} lookups={lookups} />
      )}
    </Card>
  );
}
