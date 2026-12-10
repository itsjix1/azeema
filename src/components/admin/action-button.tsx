"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import type { AdminError, AdminResult } from "@/app/[locale]/admin/actions";
import { maxReasonLength } from "@/lib/admin/validation";
import { Button } from "../ui/button";
import { TextAreaField } from "../ui/field";
import { Notice } from "../ui/notice";

type ActionButtonProps = {
  label: string;
  /** Gets the text that was entered, if any. */
  action: (text: string) => Promise<AdminResult>;
  /** What to ask for first: a reason is required, a note is not. */
  input?: "reason" | "note";
  hint?: string;
  /** A question to confirm first. */
  confirm?: string;
  variant?: "primary" | "secondary";
};

/** A button for something that an admin does. The page then shows the result. */
export function ActionButton(props: ActionButtonProps) {
  const { label, action, input, hint, confirm, variant = "secondary" } = props;
  const t = useTranslations("Admin");
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const [error, setError] = useState<AdminError | "network" | null>(null);
  const [isPending, startTransition] = useTransition();

  function show(open: boolean) {
    setIsOpen(open);
    setText("");
    setIsChecked(false);
    setError(null);
  }

  function run() {
    setError(null);
    startTransition(async () => {
      let result: typeof error;
      try {
        result = (await action(text.trim())).error;
      } catch {
        result = "network";
      }
      startTransition(() => {
        if (result) setError(result);
        else show(false);
      });
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    setIsChecked(true);
    if (input === "reason" && !text.trim()) return;
    run();
  }

  const errorNotice = error && <Notice tone="error">{t(`errors.${error}`)}</Notice>;

  if (!isOpen) {
    return (
      <div className="flex flex-col items-start gap-2">
        {errorNotice}
        <Button
          size="sm"
          variant={variant}
          disabled={isPending}
          className="max-w-full whitespace-normal!"
          onClick={input || confirm ? () => show(true) : run}
        >
          {label}
        </Button>
      </div>
    );
  }
  return (
    <form
      noValidate
      aria-label={label}
      onSubmit={submit}
      className="flex w-full flex-col gap-4 rounded-2xl border border-line p-4"
    >
      {confirm && <p>{confirm}</p>}
      {input && (
        <TextAreaField
          label={t(input)}
          hint={hint}
          error={isChecked && input === "reason" && !text.trim() ? t("reasonRequired") : undefined}
          name={input}
          dir="auto"
          rows={2}
          maxLength={maxReasonLength}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
      {errorNotice}
      <div className="flex flex-wrap justify-between gap-3">
        <Button size="sm" variant="secondary" disabled={isPending} onClick={() => show(false)}>
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={isPending}
          className="max-w-full whitespace-normal!"
        >
          {isPending ? t("saving") : label}
        </Button>
      </div>
    </form>
  );
}
