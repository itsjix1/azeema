import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { ImageError, type ImageErrorKey } from "./prepare-image";

const bucket = "vendor-images";
const uploadTimeoutMs = 3 * 60 * 1000;

export function vendorImageUrl(path: string) {
  return createClient().storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** The paths of a vendor's images in order, or null if they cannot be loaded. */
export async function listVendorImages(vendorId: string): Promise<string[] | null> {
  const { data, error } = await createClient()
    .from("vendor_images")
    .select("storage_path")
    .eq("vendor_id", vendorId)
    .order("sort_order")
    .order("id");
  if (error) return null;
  return data.map((row) => row.storage_path as string);
}

/** The database adds the vendor_images row of the file. */
export async function uploadVendorImage(
  path: string,
  blob: Blob,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new ImageError("notAllowed");
  const { url, publishableKey } = getSupabaseEnv();

  // supabase-js cannot report the progress of an upload.
  const request = new XMLHttpRequest();
  request.open("POST", `${url}/storage/v1/object/${bucket}/${path}`);
  request.setRequestHeader("apikey", publishableKey);
  request.setRequestHeader("authorization", `Bearer ${data.session.access_token}`);
  request.setRequestHeader("content-type", blob.type);
  // A path is never reused for another image.
  request.setRequestHeader("cache-control", "max-age=31536000");
  request.timeout = uploadTimeoutMs;

  await new Promise<void>((resolve, reject) => {
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new ImageError(toErrorKey(request.status, request.responseText)));
    };
    request.onerror = () => reject(new ImageError("network"));
    request.ontimeout = () => reject(new ImageError("network"));
    request.send(blob);
  });
}

// Storage often answers with status 400 and puts the actual one in the body.
function toErrorKey(status: number, body: string): ImageErrorKey {
  if (body.includes("vendor_image_limit_reached")) return "limitReached";
  let code = status;
  try {
    code = Number(JSON.parse(body).statusCode) || status;
  } catch {}
  if (code === 401 || code === 403) return "notAllowed";
  if (code === 413) return "tooLarge";
  if (code === 415) return "wrongType";
  return "generic";
}

/** The database removes the vendor_images row of the file. */
export async function deleteVendorImage(path: string): Promise<"deleted" | "notFound" | "error"> {
  const { data, error } = await createClient().storage.from(bucket).remove([path]);
  if (error) return "error";
  // Also the answer when the user may not delete the file.
  return data.length > 0 ? "deleted" : "notFound";
}

export async function reorderVendorImages(paths: string[]): Promise<boolean> {
  const { error } = await createClient().rpc("reorder_vendor_images", { paths });
  return !error;
}
