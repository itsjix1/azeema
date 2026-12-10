import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { ListSearch, LoadError, orNull, Pages, Title } from "@/components/admin/parts";
import { VendorItem } from "@/components/admin/vendor-item";
import { requireAdmin } from "@/lib/admin/access";
import { loadVendors } from "@/lib/admin/data";
import { parseListQuery, vendorFilters } from "@/lib/admin/validation";

type Props = PageProps<"/[locale]/admin/vendors">;

export default async function VendorsPage({ searchParams }: Props) {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.vendors")}</Title>
      <Suspense fallback={<div className="min-h-96" />}>
        <Vendors searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Vendors({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin();
  const query = parseListQuery(await searchParams, vendorFilters);
  const [t, found] = await Promise.all([getTranslations("Admin"), orNull(loadVendors(query))]);
  const { search, filter, page } = query;

  return (
    <>
      <ListSearch
        path="/admin/vendors"
        label={t("vendors.search")}
        search={search}
        filter={filter}
        filters={vendorFilters.map((value) => ({ value, label: t(`status.${value}`) }))}
      />
      {!found && <LoadError />}
      {found?.rows.length === 0 && <p className="text-muted">{t("none")}</p>}
      {found?.rows.map((vendor) => <VendorItem key={vendor.id} vendor={vendor} />)}
      {found && (
        <Pages path="/admin/vendors" query={{ q: search, filter }} page={page} hasMore={found.hasMore} />
      )}
    </>
  );
}
