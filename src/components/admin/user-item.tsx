import { useFormatter, useTranslations } from "next-intl";
import { banUser, demoteUser, promoteUser, unbanUser } from "@/app/[locale]/admin/actions";
import type { AdminUser } from "@/lib/admin/data";
import { Card } from "../ui/card";
import { ActionButton } from "./action-button";
import { Tag } from "./parts";

export function UserItem({ user, adminId }: { user: AdminUser; adminId: string }) {
  const t = useTranslations("Admin");
  const tRoles = useTranslations("Account.roles");
  const format = useFormatter();
  const isSelf = user.id === adminId;
  const name = user.display_name ?? user.email ?? t("noName");

  return (
    <article>
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1 wrap-anywhere">
          <h2 className="text-lg font-bold">
            <bdi>{user.display_name ?? t("noName")}</bdi>
          </h2>
          <p dir="ltr" className="rtl:text-end">
            {user.email}
          </p>
          <p className="text-sm text-muted">
            {t("users.joined", { date: format.dateTime(new Date(user.created_at), "short") })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tag tone={user.role === "admin" ? "good" : "neutral"}>{tRoles(user.role)}</Tag>
          {user.is_banned && <Tag tone="bad">{t("status.banned")}</Tag>}
          {isSelf && <Tag tone="neutral">{t("users.you")}</Tag>}
        </div>
        {user.is_banned && user.banned_reason && (
          <p className="wrap-anywhere">
            {t("reasonIs")} <bdi>{user.banned_reason}</bdi>
          </p>
        )}
        <div className="flex flex-wrap items-start gap-3">
          {user.is_banned ? (
            <ActionButton
              key="unban"
              label={t("users.unban")}
              action={unbanUser.bind(null, user.id)}
            />
          ) : (
            !isSelf && (
              <ActionButton
                key="ban"
                label={t("users.ban")}
                input="reason"
                hint={t("users.reasonHint")}
                action={banUser.bind(null, user.id)}
              />
            )
          )}
          {user.role === "admin" ? (
            <ActionButton
              key="demote"
              label={t("users.demote")}
              confirm={isSelf ? t("users.confirmDemoteSelf") : t("users.confirmDemote", { name })}
              action={demoteUser.bind(null, user.id)}
            />
          ) : (
            !user.is_banned && (
              <ActionButton
                key="promote"
                label={t("users.promote")}
                confirm={t("users.confirmPromote", { name })}
                action={promoteUser.bind(null, user.id)}
              />
            )
          )}
        </div>
      </Card>
    </article>
  );
}
