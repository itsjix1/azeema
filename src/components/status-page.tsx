import type { ReactNode } from "react";
import { Logo } from "./logo";

type StatusPageProps = { title: string; text: string; children: ReactNode };

/** The main part of a page that only says what went wrong, with ways out of it. */
export function StatusPage({ title, text, children }: StatusPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-16 text-center sm:py-24">
      <Logo className="size-20" />
      <h1 className="font-display text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="text-lg text-muted">{text}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {children}
      </div>
    </main>
  );
}
