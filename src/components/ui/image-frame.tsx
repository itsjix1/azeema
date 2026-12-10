import Image from "next/image";
import { ImageIcon } from "lucide-react";

type ImageFrameProps = {
  src?: string | null;
  alt: string;
  sizes?: string;
  className?: string;
};

/** 4:3 image with a placeholder when there is no image. */
export function ImageFrame({
  src,
  alt,
  sizes = "100vw",
  className = "",
}: ImageFrameProps) {
  return (
    <div
      className={`relative aspect-4/3 w-full overflow-hidden rounded-2xl bg-blush ${className}`}
    >
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center">
          <ImageIcon aria-hidden strokeWidth={1.5} className="size-10 text-cocoa" />
        </div>
      )}
    </div>
  );
}
