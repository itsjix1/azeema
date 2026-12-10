import { Suspense } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { LoadError, orNull, Title } from "@/components/admin/parts";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { loadOverview, type Overview } from "@/lib/admin/data";

const counts: { key: keyof Overview; path: string | null }[] = [
  { key: "open_reports", path: "/admin/reports" },
  { key: "unverified_vendors", path: "/admin/vendors?filter=unverified" },
  { key: "active_vendors", path: "/admin/vendors" },
  { key: "hidden_vendors", path: "/admin/vendors?filter=paused" },
  { key: "suspended_vendors", path: "/admin/vendors?filter=suspended" },
  // There is no page of all reviews.
  { key: "new_reviews", path: null },
  { key: "new_users", path: "/admin/users" },
];

export default async function OverviewPage() {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.overview")}</Title>
      <Suspense fallback={<div className="min-h-96" />}>
        <Counts />
      </Suspense>
    </>
  );
}

async function Counts() {
  await requireAdmin();
  const overview = await orNull(loadOverview());
  if (!overview) return <LoadError />;

  const [t, format] = await Promise.all([getTranslations("Admin.overview"), getFormatter()]);
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {counts.map(({ key, path }) => {
        const card = (
          <Card
            tone="sand"
            className={`flex h-full flex-col gap-1 p-4 ${path ? "hover:border-cocoa" : ""}`}
          >
            <span data-count={key} className="text-3xl font-bold">
              {format.number(overview[key], "integer")}
            </span>
            <span>{t(key)}</span>
          </Card>
        );
        return (
          <li key={key}>
            {path ? (
              <Link href={path} prefetch={false} className="block h-full rounded-2xl">
                {card}
              </Link>
            ) : (
              card
            )}
          </li>
        );
      })}
    </ul>
  );
}
