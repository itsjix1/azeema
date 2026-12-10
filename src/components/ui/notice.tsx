import type { ReactNode } from "react";

const tones = {
  error: "bg-blush text-cocoa-dark",
  success: "bg-verified-bg text-verified",
};

type NoticeProps = { tone: keyof typeof tones; children: ReactNode };

/** A message about the outcome of an action, announced by screen readers. */
export function Notice({ tone, children }: NoticeProps) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl px-4 py-3 ${tones[tone]}`}
    >
      {children}
    </p>
  );
}
