import { useId, type ComponentProps, type ReactNode } from "react";

type FieldProps = { label: string; hint?: string; error?: string };

const controlClasses =
  "w-full rounded-xl border border-line-strong bg-cream px-4 placeholder:text-muted focus:border-cocoa aria-invalid:border-danger";

/** What ties a control to its hint and error. */
function useFieldIds({ hint, error }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return {
    hintId,
    errorId,
    control: {
      id,
      "aria-describedby": [errorId, hintId].filter(Boolean).join(" ") || undefined,
      "aria-invalid": error ? true : undefined,
    },
  };
}

type FieldLayoutProps = FieldProps & {
  ids: ReturnType<typeof useFieldIds>;
  children: ReactNode;
};

function FieldLayout({ label, hint, error, ids, children }: FieldLayoutProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={ids.control.id} className="font-medium">
        {label}
      </label>
      {children}
      {error && <FieldError id={ids.errorId}>{error}</FieldError>}
      {hint && (
        <p id={ids.hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} data-field-error className="text-sm text-danger">
      {children}
    </p>
  );
}

/** A labelled text input. */
export function Field({
  label,
  hint,
  error,
  className = "",
  ...props
}: ComponentProps<"input"> & FieldProps) {
  const ids = useFieldIds({ label, hint, error });
  return (
    <FieldLayout {...{ label, hint, error, ids }}>
      <input {...ids.control} className={`min-h-12 ${controlClasses} ${className}`} {...props} />
    </FieldLayout>
  );
}

/** A labelled text input of several lines. */
export function TextAreaField({
  label,
  hint,
  error,
  className = "",
  ...props
}: ComponentProps<"textarea"> & FieldProps) {
  const ids = useFieldIds({ label, hint, error });
  return (
    <FieldLayout {...{ label, hint, error, ids }}>
      <textarea
        rows={4}
        {...ids.control}
        className={`py-3 ${controlClasses} ${className}`}
        {...props}
      />
    </FieldLayout>
  );
}

/** A labelled dropdown. */
export function SelectField({
  label,
  hint,
  error,
  className = "",
  ...props
}: ComponentProps<"select"> & FieldProps) {
  const ids = useFieldIds({ label, hint, error });
  return (
    <FieldLayout {...{ label, hint, error, ids }}>
      <select {...ids.control} className={`min-h-12 ${controlClasses} ${className}`} {...props} />
    </FieldLayout>
  );
}
