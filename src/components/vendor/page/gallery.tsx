"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

type GalleryProps = { photos: { src: string; alt: string }[] };

/** Photos side by side, to swipe through. */
export function Gallery({ photos }: GalleryProps) {
  const t = useTranslations("VendorPage");
  const list = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  if (photos.length === 0) return null;

  function show(target: number) {
    const element = list.current!;
    // From right to left, the next photos are at negative positions.
    const sign = getComputedStyle(element).direction === "rtl" ? -1 : 1;
    element.scrollTo({ left: sign * target * element.clientWidth, behavior: "smooth" });
  }

  const arrow =
    "absolute top-1/2 hidden size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-cream text-cocoa disabled:invisible pointer-fine:flex";

  return (
    <section aria-label={t("gallery")} className="relative">
      <ul
        ref={list}
        tabIndex={photos.length > 1 ? 0 : undefined}
        aria-label={t("gallery")}
        className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto rounded-2xl"
        onScroll={({ currentTarget: { scrollLeft, clientWidth } }) =>
          setIndex(Math.round(Math.abs(scrollLeft) / clientWidth))
        }
      >
        {photos.map(({ src, alt }, position) => (
          <li
            key={src}
            className="relative aspect-4/3 w-full shrink-0 snap-start snap-always bg-blush"
          >
            <Image
              src={src}
              alt={alt}
              fill
              unoptimized
              loading={position === 0 ? "eager" : "lazy"}
              fetchPriority={position === 0 ? "high" : "auto"}
              className="object-cover"
            />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <>
          <p className="absolute end-3 bottom-3 rounded-full bg-cream px-2.5 py-1 text-sm font-medium">
            <bdi dir="ltr">
              {t("photoCount", { number: String(index + 1), total: String(photos.length) })}
            </bdi>
          </p>
          <button
            type="button"
            className={`${arrow} start-3`}
            aria-label={t("previousPhoto")}
            disabled={index === 0}
            onClick={() => show(index - 1)}
          >
            <ChevronLeft aria-hidden className="size-6 rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            className={`${arrow} end-3`}
            aria-label={t("nextPhoto")}
            disabled={index === photos.length - 1}
            onClick={() => show(index + 1)}
          >
            <ChevronRight aria-hidden className="size-6 rtl:-scale-x-100" />
          </button>
        </>
      )}
    </section>
  );
}
