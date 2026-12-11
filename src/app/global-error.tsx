"use client";

import { useEffect } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import "./globals.css";

/**
 * For errors in the layout, which the error page of a language is part of.
 * Without the layout there is no language, so this is in both, and no fonts.
 */
export default function GlobalError({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-dvh flex-col bg-cream font-sans text-espresso antialiased">
        <title>عزيمة | Azeema</title>
        <main className="m-auto flex max-w-xl flex-col items-center gap-8 px-4 py-12 text-center">
          <Logo className="size-20" />
          <section className="flex flex-col items-center gap-3">
            <h1 className="text-2xl font-bold">حدث خطأ ما</h1>
            <p>أعد تحميل الصفحة للمحاولة مرة أخرى.</p>
            <Button href="/ar">العودة إلى الصفحة الرئيسية</Button>
          </section>
          <section lang="en" dir="ltr" className="flex flex-col items-center gap-3">
            <h2 className="text-2xl font-bold">Something went wrong</h2>
            <p>Reload the page to try again.</p>
            <Button href="/en" variant="secondary">
              Back to the home page
            </Button>
          </section>
        </main>
      </body>
    </html>
  );
}
