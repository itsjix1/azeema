import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Shows one page of reviews more. */
export function LoadMoreReviews({ path, pageCount }: { path: string; pageCount: number }) {
  const t = useTranslations("Reviews");

  return (
    <Link
      href={{ pathname: path, query: { reviews: pageCount + 1 } }}
      scroll={false}
      prefetch={false}
      rel="nofollow"
      className="inline-flex min-h-11 items-center justify-center self-center rounded-full border border-cocoa px-6 font-medium text-cocoa hover:bg-sand"
    >
      {t("loadMore")}
    </Link>
  );
}
