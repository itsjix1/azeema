import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { LoadError, orNull, Title } from "@/components/admin/parts";
import { TaxonEditor } from "@/components/admin/taxon-editor";
import { requireAdmin } from "@/lib/admin/access";
import { loadTaxonomy } from "@/lib/admin/data";
import { taxonKinds } from "@/lib/admin/validation";

export default async function TaxonomyPage() {
  const t = await getTranslations("Admin");
  return (
    <>
      <Title>{t("pages.taxonomy")}</Title>
      <Suspense fallback={<div className="min-h-96" />}>
        <Taxonomy />
      </Suspense>
    </>
  );
}

async function Taxonomy() {
  await requireAdmin();
  const [t, taxonomy] = await Promise.all([
    getTranslations("Admin.taxonomy"),
    orNull(loadTaxonomy()),
  ]);
  if (!taxonomy) return <LoadError />;

  return taxonKinds.map((kind) => (
    <section key={kind} aria-labelledby={kind} className="flex flex-col gap-3">
      <h2 id={kind} className="text-xl font-bold">
        {t(`kinds.${kind}`)}
      </h2>
      {kind === "categories" && <p className="text-sm text-muted">{t("inactiveHint")}</p>}
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {taxonomy[kind].map((taxon) => (
          <li key={taxon.id} className="py-3">
            <TaxonEditor kind={kind} taxon={taxon} />
          </li>
        ))}
      </ul>
      <TaxonEditor kind={kind} taxon={null} />
    </section>
  ));
}
