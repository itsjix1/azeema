// Runs in the browser. No imports, so that tests/prepare-image.test.mjs can
// load this file into a page as it is.

export const acceptedImageTypes = ["image/jpeg", "image/png", "image/webp"];

const maxSourceBytes = 30 * 1024 * 1024;
const maxUploadBytes = 2 * 1024 * 1024; // the limit of the storage bucket
const targetBytes = 300 * 1024;
const maxSide = 1600;
const qualities = [0.82, 0.74, 0.66, 0.58, 0.5];

export type ImageErrorKey =
  | "wrongType"
  | "tooLarge"
  | "limitReached"
  | "notAllowed"
  | "network"
  | "generic";

/** `key` is the key of a translated message. */
export class ImageError extends Error {
  key: ImageErrorKey;

  constructor(key: ImageErrorKey) {
    super(key);
    this.key = key;
  }
}

export type PreparedImage = {
  blob: Blob;
  extension: "webp" | "jpg";
  width: number;
  height: number;
};

/**
 * Shrinks and re-encodes a photo for upload. The result is encoded from pixels
 * alone, so no metadata of the original (location, camera, date) is kept.
 */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  // Some Android file pickers leave the type empty; decoding decides then.
  if (file.type && !acceptedImageTypes.includes(file.type)) {
    throw new ImageError("wrongType");
  }
  if (file.size > maxSourceBytes) throw new ImageError("tooLarge");

  const canvas = await drawResized(file);
  const { width, height } = canvas;
  try {
    // Safari cannot encode WebP and returns a PNG instead.
    let blob = await encodeToTarget(canvas, "image/webp");
    if (blob?.type !== "image/webp") blob = await encodeToTarget(canvas, "image/jpeg");
    if (blob?.type !== "image/webp" && blob?.type !== "image/jpeg") {
      throw new ImageError("generic");
    }
    if (blob.size > maxUploadBytes) throw new ImageError("tooLarge");
    return { blob, extension: blob.type === "image/webp" ? "webp" : "jpg", width, height };
  } finally {
    // Safari on iOS keeps the memory of a canvas until it is resized.
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function drawResized(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    // An image element, rather than createImageBitmap, because it applies the
    // EXIF orientation in every browser.
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new ImageError("wrongType");
    }

    const { naturalWidth, naturalHeight } = image;
    const scale = Math.min(1, maxSide / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new ImageError("generic");
    context.imageSmoothingQuality = "high";
    // JPEG has no transparency and would turn it black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lowers the quality until the image is small enough, but no further than the last step. */
async function encodeToTarget(canvas: HTMLCanvasElement, type: string) {
  let blob: Blob | null = null;
  for (const quality of qualities) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob || blob.type !== type || blob.size <= targetBytes) break;
  }
  return blob;
}
