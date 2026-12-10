import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { LoadError, orNull, Pages, Title } from "@/components/admin/parts";
import { ReportItem } from "@/components/admin/report-item";
import { requireAdmin } from "@/lib/admin/access";
import { loadReports } from "@/lib/admin/data";
import { parseListQuery } from "@/lib/admin/validation";

type Props = PageProps<"/[locale]/admin/reports">;

export default async function ReportsPage({ searchParams }: Props) {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.reports")}</Title>
      <p className="text-muted">{t("reports.intro")}</p>
      <Suspense fallback={<div className="min-h-96" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Reports({ searchParams }: Pick<Props, "searchParams">) {
  const adminId = await requireAdmin();
  const { page } = parseListQuery(await searchParams);
  const [t, found] = await Promise.all([getTranslations("Admin"), orNull(loadReports(page))]);
  if (!found) return <LoadError />;

  return (
    <>
      {found.rows.length === 0 && <p>{t("reports.none")}</p>}
      {found.rows.map((report) => (
        <ReportItem key={report.id} report={report} adminId={adminId} />
      ))}
      <Pages path="/admin/reports" page={page} hasMore={found.hasMore} />
    </>
  );
}
