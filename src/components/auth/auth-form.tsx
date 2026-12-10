"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { toAuthErrorKey, type AuthErrorKey } from "@/lib/auth-errors";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

type Values = { email: string; password: string };

type AuthFormProps = {
  email?: boolean;
  /** "current" to log in, "new" to choose a password. */
  password?: "current" | "new";
  submitLabel: string;
  /** Shown until the first submission. */
  initialError?: AuthErrorKey;
  onSubmit: (values: Values) => Promise<{ error: object | null }>;
};

/**
 * Submits from the browser rather than through a Server Action: Supabase limits
 * attempts by IP address, and on the server all users would share one.
 */
export function AuthForm({ email, password, submitLabel, initialError, onSubmit }: AuthFormProps) {
  const t = useTranslations("Auth");

  const [state, submit, isPending] = useActionState<
    { email: string; error?: AuthErrorKey },
    FormData
  >(
    async (_previous, formData) => {
      const values = {
        email: String(formData.get("email") ?? "").trim(),
        password: String(formData.get("password") ?? ""),
      };
      try {
        const { error } = await onSubmit(values);
        return { email: values.email, error: error ? toAuthErrorKey(error) : undefined };
      } catch {
        return { email: values.email, error: "generic" };
      }
    },
    { email: "", error: initialError },
  );

  return (
    <form action={submit} className="flex flex-col gap-5">
      {state.error && !isPending && <Notice tone="error">{t(`errors.${state.error}`)}</Notice>}
      {email && (
        <Field
          label={t("email")}
          name="email"
          type="email"
          autoComplete="email"
          dir="ltr"
          required
          defaultValue={state.email}
        />
      )}
      {password && (
        <Field
          label={t("password")}
          hint={password === "new" ? t("passwordHint") : undefined}
          name="password"
          type="password"
          autoComplete={password === "new" ? "new-password" : "current-password"}
          minLength={password === "new" ? 8 : undefined}
          dir="ltr"
          required
        />
      )}
      <Button type="submit" disabled={isPending}>
        {isPending ? t("pending") : submitLabel}
      </Button>
    </form>
  );
}
