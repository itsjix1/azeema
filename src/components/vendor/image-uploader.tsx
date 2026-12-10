"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Camera, ImageIcon, ImagePlus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { photosChanged } from "@/app/[locale]/vendor/actions";
import { maxVendorImages } from "@/lib/limits";
import {
  acceptedImageTypes,
  ImageError,
  prepareImage,
  type ImageErrorKey,
} from "@/lib/vendor-images/prepare-image";
import {
  deleteVendorImage,
  listVendorImages,
  reorderVendorImages,
  uploadVendorImage,
} from "@/lib/vendor-images/storage";
import { vendorImageUrl } from "@/lib/vendor-images/url";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

type Upload = {
  id: string;
  file: File;
  previewUrl?: string;
  progress?: number; // 0 to 1, once the upload has started
  error?: ImageErrorKey;
};

type NoticeKey = `errors.${ImageErrorKey}` | "deleteError" | "orderError";

type ImageUploaderProps = {
  vendorId: string;
  /** Storage paths in order. */
  initialImages: string[];
  /** Called with the saved images when they or the uploads change. Must be stable. */
  onChange?: (state: { images: string[]; isUploading: boolean }) => void;
};

/** Adds, reorders and deletes the images of a vendor. Changes are saved at once. */
export function ImageUploader({ vendorId, initialImages, onChange }: ImageUploaderProps) {
  const t = useTranslations("VendorImages");
  const [images, setImages] = useState(initialImages);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeKey | null>(null);

  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  // One at a time: phones run out of memory when they decode photos in
  // parallel, and the last order must be the last one saved.
  const uploadQueue = useRef(Promise.resolve());
  const orderQueue = useRef(Promise.resolve());

  const activeUploads = uploads.filter((upload) => !upload.error).length;
  const count = images.length + activeUploads;
  const isFull = count >= maxVendorImages;
  const isUploading = activeUploads > 0;

  useEffect(() => {
    onChange?.({ images, isUploading });
  }, [onChange, images, isUploading]);

  function refreshPublicPage() {
    // The change itself is saved. Without this, it only shows a little later.
    photosChanged().catch(() => {});
  }

  async function reload() {
    const current = await listVendorImages(vendorId);
    if (current) setImages(current);
  }

  function updateUpload(id: string, changes: Partial<Upload>) {
    setUploads((all) => all.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  function removeUpload(id: string) {
    setUploads((all) => all.filter((item) => item.id !== id));
  }

  function enqueue(upload: Upload) {
    uploadQueue.current = uploadQueue.current.then(() => runUpload(upload));
  }

  async function runUpload({ id, file }: Upload) {
    let previewUrl: string | undefined;
    try {
      const { blob, extension } = await prepareImage(file);
      previewUrl = URL.createObjectURL(blob);
      updateUpload(id, { previewUrl, progress: 0 });

      const path = `${vendorId}/${crypto.randomUUID()}.${extension}`;
      await uploadVendorImage(path, blob, (progress) => updateUpload(id, { progress }));
      setImages((all) => [...all, path]);
      removeUpload(id);
      refreshPublicPage();
    } catch (error) {
      const key = error instanceof ImageError ? error.key : "generic";
      updateUpload(id, { error: key, previewUrl: undefined, progress: undefined });
      // Images were added somewhere else, so the list here is out of date.
      if (key === "limitReached") await reload();
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    }
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // so that the same file can be chosen again

    const accepted = files.slice(0, Math.max(0, maxVendorImages - count));
    setNotice(accepted.length < files.length ? "errors.limitReached" : null);

    const added = accepted.map((file): Upload => ({ id: crypto.randomUUID(), file }));
    setUploads((all) => [...all, ...added]);
    added.forEach(enqueue);
  }

  function retry(upload: Upload) {
    if (isFull) {
      setNotice("errors.limitReached");
      return;
    }
    setNotice(null);
    updateUpload(upload.id, { error: undefined });
    enqueue(upload);
  }

  function move(index: number, offset: 1 | -1) {
    const next = [...images];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setImages(next);
    setNotice(null);
    orderQueue.current = orderQueue.current.then(async () => {
      if (await reorderVendorImages(next)) return refreshPublicPage();
      setNotice("orderError");
      await reload();
    });
  }

  async function remove(path: string) {
    if (!window.confirm(t("confirmDelete"))) return;
    setNotice(null);
    setDeletingPath(path);
    const result = await deleteVendorImage(path);
    if (result === "deleted") {
      setImages((all) => all.filter((item) => item !== path));
      refreshPublicPage();
    } else if (result === "notFound") await reload();
    else setNotice("deleteError");
    setDeletingPath(null);
  }

  const noticeValues = { max: String(maxVendorImages) };
  const iconButton =
    "flex size-11 cursor-pointer items-center justify-center rounded-full text-cocoa hover:bg-sand disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <section aria-label={t("title")} className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl font-bold">{t("title")}</h2>
        <p className="text-sm text-muted">
          {t("count", { count: String(images.length), max: String(maxVendorImages) })}
        </p>
      </div>
      <p className="text-sm text-muted">{t("hint")}</p>

      {notice && <Notice tone="error">{t(notice, noticeValues)}</Notice>}

      <div className="flex flex-wrap gap-3">
        <Button onClick={() => galleryInput.current?.click()} disabled={isFull}>
          <ImagePlus aria-hidden className="size-5" />
          {t("choose")}
        </Button>
        {/* Android's photo picker offers no camera, hence a separate button. */}
        <div className="hidden pointer-coarse:block">
          <Button
            variant="secondary"
            onClick={() => cameraInput.current?.click()}
            disabled={isFull}
          >
            <Camera aria-hidden className="size-5" />
            {t("takePhoto")}
          </Button>
        </div>
        <input
          ref={galleryInput}
          type="file"
          accept={acceptedImageTypes.join(",")}
          multiple
          hidden
          aria-label={t("choose")}
          onChange={addFiles}
        />
        <input
          ref={cameraInput}
          type="file"
          accept={acceptedImageTypes.join(",")}
          capture="environment"
          hidden
          aria-label={t("takePhoto")}
          onChange={addFiles}
        />
      </div>

      <p role="status" className="sr-only">
        {activeUploads > 0 ? t("uploading", { count: String(activeUploads) }) : ""}
      </p>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((path, index) => {
          const number = String(index + 1);
          const isDeleting = deletingPath === path;
          return (
            <li
              key={path}
              className={`overflow-hidden rounded-2xl border border-line ${isDeleting ? "opacity-50" : ""}`}
            >
              <div className="relative aspect-4/3 bg-blush">
                <Image
                  src={vendorImageUrl(path)}
                  alt={t("imageAlt", { number })}
                  fill
                  unoptimized
                  className="object-cover"
                />
                {index === 0 && (
                  <span className="absolute start-2 top-2 rounded-full bg-cream px-2.5 py-1 text-sm font-medium">
                    {t("cover")}
                  </span>
                )}
              </div>
              <div className="flex justify-between">
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t("moveEarlier", { number })}
                  disabled={index === 0 || isDeleting}
                  onClick={() => move(index, -1)}
                >
                  <ArrowLeft aria-hidden className="size-5 rtl:-scale-x-100" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t("delete", { number })}
                  disabled={deletingPath !== null}
                  onClick={() => remove(path)}
                >
                  <Trash2 aria-hidden className="size-5" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t("moveLater", { number })}
                  disabled={index === images.length - 1 || isDeleting}
                  onClick={() => move(index, 1)}
                >
                  <ArrowRight aria-hidden className="size-5 rtl:-scale-x-100" />
                </button>
              </div>
            </li>
          );
        })}

        {uploads.map((upload) => (
          <li key={upload.id} className="overflow-hidden rounded-2xl border border-line">
            {upload.error ? (
              <div className="flex h-full flex-col gap-2 p-3">
                <p dir="auto" className="truncate text-sm text-muted">
                  {upload.file.name}
                </p>
                <p role="alert" className="text-sm text-danger">
                  {t(`errors.${upload.error}`, noticeValues)}
                </p>
                <div className="mt-auto flex flex-wrap gap-2">
                  {(upload.error === "network" || upload.error === "generic") && (
                    <Button size="sm" onClick={() => retry(upload)}>
                      {t("retry")}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => removeUpload(upload.id)}>
                    {t("dismiss")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative flex aspect-4/3 items-center justify-center bg-blush">
                  {upload.previewUrl ? (
                    <Image
                      src={upload.previewUrl}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover opacity-60"
                    />
                  ) : (
                    <ImageIcon aria-hidden strokeWidth={1.5} className="size-10 text-cocoa" />
                  )}
                </div>
                <div className="flex min-h-11 items-center px-3">
                  {upload.progress === undefined ? (
                    <span className="text-sm text-muted">{t("waiting")}</span>
                  ) : (
                    <progress
                      className="h-2 w-full accent-cocoa"
                      max={1}
                      value={upload.progress}
                      aria-label={t("progress")}
                    />
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
