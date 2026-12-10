"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { withLocale } from "@/lib/paths";
import { createClient } from "@/lib/supabase/client";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

export function SignOutButton() {
  const t = useTranslations("Account");
  const locale = useLocale();
  const [failed, submit, isPending] = useActionState(async () => {
    // "local" leaves the user's other devices signed in.
    const { error } = await createClient().auth.signOut({ scope: "local" });
    if (error) return true;
    // A full page load, so that going back cannot show the account again.
    window.location.replace(withLocale("/", locale));
    return false;
  }, false);

  return (
    <form action={submit} className="flex flex-col gap-4">
      {failed && !isPending && <Notice tone="error">{t("signOutError")}</Notice>}
      <Button type="submit" variant="secondary" disabled={isPending}>
        {t("signOut")}
      </Button>
    </form>
  );
}
