"use client";

import { useState } from "react";
import { Button } from "./button";
import { Notice } from "./notice";

type DeletionFormProps = {
  id: string;
  labels: Record<"title" | "text" | "confirm" | "delete" | "deleting" | "cancel", string>;
  error: string | null;
  submit: (formData: FormData) => void;
  isPending: boolean;
};

/** A link-like button that opens a form to delete something for good. */
export function DeletionForm({ id, labels, error, submit, isPending }: DeletionFormProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="min-h-11 cursor-pointer self-start font-medium text-danger underline underline-offset-4"
      >
        {labels.title}
      </button>
    );
  }
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-2xl border border-danger p-5 sm:p-6"
    >
      <h2 id={id} className="text-lg font-bold text-danger">
        {labels.title}
      </h2>
      <p>{labels.text}</p>
      <form action={submit} className="flex flex-col gap-4">
        {error && !isPending && <Notice tone="error">{error}</Notice>}
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" name="confirm" required className="size-5 shrink-0 accent-cocoa" />
          {labels.confirm}
        </label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? labels.deleting : labels.delete}
          </Button>
          <Button variant="secondary" disabled={isPending} onClick={() => setIsOpen(false)}>
            {labels.cancel}
          </Button>
        </div>
      </form>
    </section>
  );
}
