import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  suspendVendor,
  unsuspendVendor,
  unverifyVendor,
  verifyVendor,
} from "@/app/[locale]/admin/actions";
import type { AdminVendor } from "@/lib/admin/data";
import { Card } from "../ui/card";
import { TextLink } from "../ui/text-link";
import { ActionButton } from "./action-button";
import { Tag } from "./parts";

export function VendorItem({ vendor }: { vendor: AdminVendor }) {
  const t = useTranslations("Admin");
  const tReasons = useTranslations("Reviews.report.reasons");
  const locale = useLocale();
  const format = useFormatter();
  const reports = vendor.open_reports;
  const isPublic = vendor.is_active && !vendor.is_suspended && !vendor.is_owner_banned;
  const city = locale === "ar" ? vendor.city_name_ar : vendor.city_name_en;

  return (
    <article>
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-bold wrap-anywhere">
            <bdi>{vendor.business_name}</bdi>
          </h2>
          <p dir="ltr" className="text-sm wrap-anywhere text-muted rtl:text-end">
            {vendor.slug}
          </p>
          <p className="text-sm wrap-anywhere text-muted">
            {[vendor.owner_name ?? t("noName"), city].filter(Boolean).join(" · ")}
            {" · "}
            {format.dateTime(new Date(vendor.created_at), "short")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {vendor.is_verified ? (
            <Tag tone="good">{t("status.verified")}</Tag>
          ) : (
            <Tag tone="neutral">{t("status.unverified")}</Tag>
          )}
          {vendor.is_suspended && <Tag tone="bad">{t("status.suspended")}</Tag>}
          {!vendor.is_active && <Tag tone="neutral">{t("status.paused")}</Tag>}
          {vendor.is_owner_banned && <Tag tone="bad">{t("status.ownerBanned")}</Tag>}
        </div>
        {vendor.is_suspended && vendor.suspended_reason && (
          <p className="wrap-anywhere">
            {t("reasonIs")} <bdi>{vendor.suspended_reason}</bdi>
          </p>
        )}
        {reports.length > 0 && (
          <section className="rounded-xl bg-sand p-4">
            <h3 className="font-bold">
              {t("vendors.openReports", { number: String(reports.length) })}
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {reports.map((report) => (
                <li key={report.id} className="text-sm wrap-anywhere">
                  <span className="font-medium">{tReasons(report.reason)}</span>
                  {" · "}
                  {format.dateTime(new Date(report.created_at), "short")}
                  {report.details && <p dir="auto">{report.details}</p>}
                </li>
              ))}
            </ul>
            <TextLink href="/admin/reports" prefetch={false}>
              {t("vendors.goToReports")}
            </TextLink>
          </section>
        )}
        <div className="flex flex-wrap items-start gap-3">
          {vendor.is_verified ? (
            <ActionButton
              key="unverify"
              label={t("vendors.unverify")}
              action={unverifyVendor.bind(null, vendor.id)}
            />
          ) : (
            <ActionButton
              key="verify"
              label={t("vendors.verify")}
              action={verifyVendor.bind(null, vendor.id)}
            />
          )}
          {vendor.is_suspended ? (
            <ActionButton
              key="unsuspend"
              label={t("vendors.unsuspend")}
              action={unsuspendVendor.bind(null, vendor.id)}
            />
          ) : (
            <ActionButton
              key="suspend"
              label={t("vendors.suspend")}
              input="reason"
              hint={t("vendors.reasonHint")}
              action={suspendVendor.bind(null, vendor.id)}
            />
          )}
          {isPublic && (
            <TextLink href={`/vendors/${vendor.slug}`} prefetch={false}>
              {t("publicPage")}
            </TextLink>
          )}
        </div>
      </Card>
    </article>
  );
}
