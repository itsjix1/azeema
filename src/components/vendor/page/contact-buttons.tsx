"use client";

import { useState } from "react";
import { ExternalLink, MessageCircle, Phone, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { whatsappUrl } from "@/lib/vendor/format";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";

type Problem = "contactError" | "contactUnavailable" | "contactLimit";
type Contact = { phone: string | null; whatsapp: string | null };
type Channel = "phone" | "whatsapp";

type ContactButtonsProps = { vendorId: string; vendorName: string; instagram: string | null };

/** The numbers are only fetched when asked for, so that they cannot be
 *  collected from the pages. */
export function ContactButtons({ vendorId, vendorName, instagram }: ContactButtonsProps) {
  const t = useTranslations("VendorPage");
  const tListing = useTranslations("Listing");
  const [contact, setContact] = useState<Contact | null>(null);
  const [pending, setPending] = useState<Channel | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  function hrefOf(channel: Channel, { phone, whatsapp }: Contact) {
    if (channel === "phone") return phone && `tel:${phone}`;
    return whatsapp && whatsappUrl(whatsapp, vendorName);
  }

  async function open(channel: Channel) {
    setPending(channel);
    setProblem(null);
    const { data, error } = await createClient()
      .rpc("get_vendor_contact", { vendor_id: vendorId })
      .maybeSingle<Contact>();
    setPending(null);
    // The code is from get_vendor_contact().
    if (error) return setProblem(error.code === "PT429" ? "contactLimit" : "contactError");
    // Nothing is found for a listing that is hidden.
    if (!data?.phone && !data?.whatsapp) return setProblem("contactUnavailable");
    setContact(data);
    const href = hrefOf(channel, data);
    // Browsers may refuse this so long after the tap. The button is a link by
    // then, which can be tapped again.
    if (href) window.location.assign(href);
  }

  function contactButton(channel: Channel, label: string, Icon: LucideIcon) {
    const href = contact && hrefOf(channel, contact);
    const style = {
      variant: channel === "whatsapp" ? "primary" : "secondary",
      className: "flex-1 px-4",
    } as const;
    const content = (
      <>
        <Icon aria-hidden className="size-5" />
        {pending === channel ? t("loading") : label}
      </>
    );
    if (href) {
      return (
        <Button href={href} {...style}>
          {content}
        </Button>
      );
    }
    return (
      <Button
        {...style}
        disabled={pending !== null || contact !== null}
        onClick={() => open(channel)}
      >
        {content}
      </Button>
    );
  }

  return (
    <section aria-label={t("contact")} className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {contactButton("whatsapp", tListing("whatsapp"), MessageCircle)}
        {contactButton("phone", t("call"), Phone)}
        {instagram && (
          <Button
            href={`https://www.instagram.com/${instagram}/`}
            target="_blank"
            rel="noopener"
            variant="secondary"
            className="flex-1 px-4"
          >
            {t("instagram")}
            <ExternalLink aria-hidden className="size-4 rtl:-scale-x-100" />
          </Button>
        )}
      </div>
      <div role="status" className="empty:hidden">
        {contact?.phone && (
          <p>
            {tListing("phone")}: <bdi dir="ltr">{contact.phone}</bdi>
          </p>
        )}
        {contact && !contact.whatsapp && <p>{t("noWhatsapp")}</p>}
      </div>
      {problem && <Notice tone="error">{t(problem)}</Notice>}
    </section>
  );
}
