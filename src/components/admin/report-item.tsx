import { useFormatter, useLocale, useTranslations } from "next-intl";
import { resolveReport } from "@/app/[locale]/admin/actions";
import type { AdminReport } from "@/lib/admin/data";
import { Card } from "../ui/card";
import { Rating } from "../ui/rating";
import { TextLink } from "../ui/text-link";
import { ActionButton } from "./action-button";
import { Tag } from "./parts";

/** A report, with what it is about. */
export function ReportItem({ report, adminId }: { report: AdminReport; adminId: string }) {
  const t = useTranslations("Admin");
  const tReasons = useTranslations("Reviews.report.reasons");
  const format = useFormatter();
  const { vendor, review, person, target_type } = report;
  const isGone = target_type === "vendor" ? !vendor : !review;

  return (
    <article>
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold">
            {t(`reports.${target_type}`)}: {tReasons(report.reason)}
          </h2>
          <p className="text-sm wrap-anywhere text-muted">
            {format.dateTime(new Date(report.created_at), "withTime")}
            {" · "}
            {t("reports.by")} <bdi>{report.reporter_name ?? t("noName")}</bdi>
          </p>
          {report.details && (
            <p dir="auto" className="wrap-anywhere whitespace-pre-line">
              {report.details}
            </p>
          )}
        </div>

        {isGone ? (
          <p className="rounded-xl bg-sand p-4">{t("reports.gone")}</p>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl bg-sand p-4 wrap-anywhere">
            {review && <ReviewContext review={review} person={person} />}
            {vendor && <VendorContext vendor={vendor} showBio={!review} />}
            {!review && person?.is_banned && <Tag tone="bad">{t("status.ownerBanned")}</Tag>}
          </div>
        )}

        {report.other_reports > 0 && (
          <p className="text-sm text-muted">
            {t("reports.others", { number: String(report.other_reports) })}
          </p>
        )}
        <div className="flex flex-wrap items-start gap-3">
          <ActionButton
            label={t("reports.dismiss")}
            input="note"
            hint={t("reports.privateNote")}
            action={resolveReport.bind(null, report.id, "dismissed")}
          />
          {review && (
            <ActionButton
              label={t("reports.deleteReview")}
              input="note"
              hint={t("reports.privateNote")}
              action={resolveReport.bind(null, report.id, "review_deleted")}
            />
          )}
          {!isGone && vendor && !vendor.is_suspended && (
            <ActionButton
              label={t("reports.suspendVendor")}
              input="note"
              hint={t("reports.vendorNote", { name: vendor.business_name })}
              action={resolveReport.bind(null, report.id, "vendor_suspended")}
            />
          )}
          {!isGone && person && !person.is_banned && person.id !== adminId && (
            <ActionButton
              label={t(review ? "reports.banAuthor" : "reports.banOwner")}
              input="note"
              hint={t("reports.userNote")}
              action={resolveReport.bind(null, report.id, "user_banned")}
            />
          )}
        </div>
      </Card>
    </article>
  );
}

function ReviewContext({
  review,
  person,
}: {
  review: NonNullable<AdminReport["review"]>;
  person: AdminReport["person"];
}) {
  const t = useTranslations("Admin");
  const format = useFormatter();
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Rating value={review.rating} />
        <bdi className="font-medium">{person?.name ?? t("noName")}</bdi>
        <span className="text-sm text-muted">
          {format.dateTime(new Date(review.created_at), "short")}
        </span>
        {person?.is_banned && <Tag tone="bad">{t("status.banned")}</Tag>}
      </p>
      <blockquote dir="auto" className="whitespace-pre-line">
        {review.comment}
      </blockquote>
      {review.reply && (
        <div className="border-s-2 border-line-strong ps-3">
          <p className="text-sm text-muted">{t("reports.reply")}</p>
          <p dir="auto" className="whitespace-pre-line">
            {review.reply}
          </p>
        </div>
      )}
    </div>
  );
}

function VendorContext({
  vendor,
  showBio,
}: {
  vendor: NonNullable<AdminReport["vendor"]>;
  showBio: boolean;
}) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const bio = locale === "ar" ? vendor.bio_ar || vendor.bio_en : vendor.bio_en || vendor.bio_ar;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-2">
        <bdi className="font-medium">{vendor.business_name}</bdi>
        {vendor.is_verified && <Tag tone="good">{t("status.verified")}</Tag>}
        {vendor.is_suspended && <Tag tone="bad">{t("status.suspended")}</Tag>}
        {!vendor.is_active && <Tag tone="neutral">{t("status.paused")}</Tag>}
      </p>
      {showBio && bio && (
        <p dir="auto" className="whitespace-pre-line">
          {bio}
        </p>
      )}
      {vendor.is_public && (
        <div>
          <TextLink href={`/vendors/${vendor.slug}`} prefetch={false}>
            {t("publicPage")}
          </TextLink>
        </div>
      )}
    </div>
  );
}
