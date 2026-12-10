"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { sendReport, type ReviewError } from "@/app/[locale]/vendors/actions";
import {
  maxDetailsLength,
  reportReasons,
  type ReportReason,
  type ReportTarget,
} from "@/lib/reviews/validation";
import { Button } from "../ui/button";
import { SelectField, TextAreaField } from "../ui/field";
import { Notice } from "../ui/notice";

type ReportButtonProps = { targetType: ReportTarget; targetId: string };

/** For signed-in users, to report a vendor or a review. */
export function ReportButton({ targetType, targetId }: ReportButtonProps) {
  const t = useTranslations("Reviews");
  const [state, setState] = useState<"closed" | "open" | "sent">("closed");
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const [error, setError] = useState<ReviewError | "network" | null>(null);
  const [isPending, startTransition] = useTransition();

  function show(next: typeof state) {
    setState(next);
    setIsChecked(false);
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    setIsChecked(true);
    setError(null);
    if (!reason) return;
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await sendReport({ targetType, targetId, reason, details })).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        if (result) setError(result);
        else setState("sent");
      });
    });
  }

  if (state === "sent") return <Notice tone="success">{t("report.sent")}</Notice>;
  if (state === "closed") {
    return (
      <button
        type="button"
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 self-start text-sm text-muted underline underline-offset-4 hover:text-espresso"
        aria-label={t(`report.${targetType}`)}
        onClick={() => show("open")}
      >
        <Flag aria-hidden className="size-4" />
        {t(targetType === "vendor" ? "report.vendor" : "report.open")}
      </button>
    );
  }
  return (
    <form
      noValidate
      aria-label={t(`report.${targetType}`)}
      onSubmit={submit}
      className="flex w-full flex-col gap-4 rounded-2xl border border-line p-5"
    >
      <SelectField
        label={t("report.reason")}
        error={isChecked && !reason ? t("fieldErrors.reason") : undefined}
        name="reason"
        autoFocus
        value={reason}
        onChange={(event) => setReason(event.target.value as ReportReason)}
      >
        <option value="" disabled>
          {t("report.chooseReason")}
        </option>
        {reportReasons.map((item) => (
          <option key={item} value={item}>
            {t(`report.reasons.${item}`)}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label={t("report.details")}
        name="details"
        dir="auto"
        maxLength={maxDetailsLength}
        value={details}
        onChange={(event) => setDetails(event.target.value)}
      />
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="secondary" disabled={isPending} onClick={() => show("closed")}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? t("report.sending") : t("report.send")}
        </Button>
      </div>
    </form>
  );
}
