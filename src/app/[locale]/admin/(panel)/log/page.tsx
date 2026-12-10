import { Suspense } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { LoadError, orNull, Pages, Title } from "@/components/admin/parts";
import { requireAdmin } from "@/lib/admin/access";
import { loadLog, type LogEntry } from "@/lib/admin/data";
import { parseListQuery } from "@/lib/admin/validation";

type Props = PageProps<"/[locale]/admin/log">;

export default async function LogPage({ searchParams }: Props) {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.log")}</Title>
      <p className="text-muted">{t("log.intro")}</p>
      <Suspense fallback={<div className="min-h-96" />}>
        <Log searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Log({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin();
  const { page } = parseListQuery(await searchParams);
  const [t, found] = await Promise.all([getTranslations("Admin"), orNull(loadLog(page))]);
  if (!found) return <LoadError />;

  return (
    <>
      {found.rows.length === 0 && <p>{t("log.none")}</p>}
      <ol className="flex flex-col divide-y divide-line border-y border-line empty:hidden">
        {found.rows.map((entry) => (
          <li key={entry.id} className="py-3">
            <Entry entry={entry} />
          </li>
        ))}
      </ol>
      <Pages path="/admin/log" page={page} hasMore={found.hasMore} />
    </>
  );
}

async function Entry({ entry }: { entry: LogEntry }) {
  const [t, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  const actionKey = `log.actions.${entry.action}` as Parameters<typeof t.has>[0];

  return (
    <article className="grid gap-x-6 wrap-anywhere sm:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="text-sm text-muted">
        <p>{format.dateTime(new Date(entry.created_at), "withTime")}</p>
        <p>
          <bdi>{entry.admin_name ?? t("noName")}</bdi>
        </p>
      </div>
      <div>
        <p>
          <span className="font-medium">
            {/* An action that a later migration has added may have no name yet. */}
            {t.has(actionKey) ? t(actionKey) : entry.action}
          </span>
          {": "}
          <bdi>{entry.target_label ?? entry.target_id}</bdi>
        </p>
        {entry.reason && (
          <p className="text-sm">
            {t("reasonIs")} <bdi>{entry.reason}</bdi>
          </p>
        )}
        {changesOf(entry).map(([field, before, after]) => (
          <p key={field} dir="ltr" className="text-sm text-muted rtl:text-end">
            {field}: {before} → {after}
          </p>
        ))}
      </div>
    </article>
  );
}

/** The old and new values that the log has of some changes. */
function changesOf({ details }: LogEntry): [field: string, before: string, after: string][] {
  return Object.entries(details).flatMap(([field, change]) =>
    field !== "fields" && Array.isArray(change) && change.length === 2
      ? [[field, String(change[0]), String(change[1])]]
      : [],
  );
}
