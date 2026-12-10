import type { LucideIcon } from "lucide-react";
import { Card } from "./card";

type CategoryTileProps = {
  icon: LucideIcon;
  label: string;
};

export function CategoryTile({ icon: Icon, label }: CategoryTileProps) {
  return (
    <Card
      tone="sand"
      className="flex h-full flex-col items-center justify-center gap-3 px-4 py-6 text-center"
    >
      <Icon aria-hidden strokeWidth={1.5} className="size-8 text-cocoa" />
      <span className="font-medium">{label}</span>
    </Card>
  );
}
