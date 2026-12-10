import type { ReactNode } from "react";
import { BadgeCheck } from "lucide-react";

const variants = {
  verified: { classes: "bg-verified-bg text-verified", Icon: BadgeCheck },
};

type BadgeProps = {
  variant?: keyof typeof variants;
  children: ReactNode;
};

export function Badge({ variant = "verified", children }: BadgeProps) {
  const { classes, Icon } = variants[variant];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium ${classes}`}
    >
      <Icon aria-hidden className="size-4" />
      {children}
    </span>
  );
}
