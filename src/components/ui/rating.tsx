import { Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

/** A rating out of 5. The number is always shown, so the star is decorative. */
export function Rating({ value }: { value: number }) {
  const t = useTranslations("Reviews");
  const rating = useFormatter().number(value, "decimal");

  return (
    <span className="inline-flex items-center gap-1 font-medium text-espresso">
      <Star aria-hidden className="size-4 fill-gold text-gold" />
      <span aria-hidden>{rating}</span>
      <span className="sr-only">{t("rating", { rating })}</span>
    </span>
  );
}
