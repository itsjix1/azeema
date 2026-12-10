import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";

export function TextLink(props: ComponentProps<typeof Link>) {
  return (
    <Link
      className="inline-flex min-h-11 items-center font-medium text-cocoa underline underline-offset-4 hover:text-cocoa-dark"
      {...props}
    />
  );
}
