import type { LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card } from "./card";

type CategoryTileProps = {
  icon: LucideIcon;
  label: string;
  href: string;
};

export function CategoryTile({ icon: Icon, label, href }: CategoryTileProps) {
  return (
    <Link href={href} prefetch={false} className="block h-full rounded-2xl">
      <Card
        tone="sand"
        className="flex h-full flex-col items-center justify-center gap-3 px-4 py-6 text-center hover:border-cocoa"
      >
        <Icon aria-hidden strokeWidth={1.5} className="size-8 text-cocoa" />
        <span className="font-medium">{label}</span>
      </Card>
    </Link>
  );
}
