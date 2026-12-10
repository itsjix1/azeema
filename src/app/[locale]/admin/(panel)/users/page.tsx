import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { ListSearch, LoadError, orNull, Pages, Title } from "@/components/admin/parts";
import { UserItem } from "@/components/admin/user-item";
import { requireAdmin } from "@/lib/admin/access";
import { loadUsers } from "@/lib/admin/data";
import { parseListQuery, userFilters } from "@/lib/admin/validation";

type Props = PageProps<"/[locale]/admin/users">;

export default async function UsersPage({ searchParams }: Props) {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.users")}</Title>
      <Suspense fallback={<div className="min-h-96" />}>
        <Users searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Users({ searchParams }: Pick<Props, "searchParams">) {
  const adminId = await requireAdmin();
  const query = parseListQuery(await searchParams, userFilters);
  const [t, found] = await Promise.all([getTranslations("Admin"), orNull(loadUsers(query))]);
  const { search, filter, page } = query;

  return (
    <>
      <ListSearch
        path="/admin/users"
        label={t("users.search")}
        search={search}
        filter={filter}
        filters={userFilters.map((value) => ({ value, label: t(`users.filters.${value}`) }))}
      />
      {!found && <LoadError />}
      {found?.rows.length === 0 && <p className="text-muted">{t("none")}</p>}
      {found?.rows.map((user) => <UserItem key={user.id} user={user} adminId={adminId} />)}
      {found && (
        <Pages path="/admin/users" query={{ q: search, filter }} page={page} hasMore={found.hasMore} />
      )}
    </>
  );
}
