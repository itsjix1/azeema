"use client";

import { useState } from "react";
import { MapPinned } from "lucide-react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { parsePoint } from "@/lib/geo";
import { createClient } from "@/lib/supabase/client";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";

const CircleMap = dynamic(() => import("./circle-map"), {
  ssr: false,
  loading: () => <div className="size-full bg-sand" />,
});

/** The approximate area of a vendor. Nothing is loaded until it is asked for. */
export function AreaMap({ vendorId }: { vendorId: string }) {
  const t = useTranslations("VendorPage");
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function show() {
    setIsLoading(true);
    setHasFailed(false);
    const { data } = await createClient()
      .from("vendors")
      .select("approx_location")
      .eq("id", vendorId)
      .maybeSingle();
    setIsLoading(false);
    if (data?.approx_location) setCenter(parsePoint(data.approx_location));
    else setHasFailed(true);
  }

  if (center) {
    return (
      <>
        <div className="relative isolate h-72 overflow-hidden rounded-xl border border-line-strong">
          <CircleMap
            center={center}
            onFail={() => {
              setCenter(null);
              setHasFailed(true);
            }}
          />
        </div>
        <p className="text-sm text-muted">{t("mapNote")}</p>
      </>
    );
  }
  return (
    <>
      {hasFailed && <Notice tone="error">{t("mapFailed")}</Notice>}
      <Button variant="secondary" className="self-start" disabled={isLoading} onClick={show}>
        <MapPinned aria-hidden className="size-5" />
        {isLoading ? t("loading") : t("showMap")}
      </Button>
    </>
  );
}
