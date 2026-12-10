import { getViewer, type Viewer } from "@/lib/reviews/data";
import { getUserId } from "@/lib/supabase/server";
import { ReportButton } from "./report-button";

/** For reporting a vendor. Only for signed-in users other than its owner. */
export async function VendorReport({ vendorId }: { vendorId: string }) {
  // Prerendering stops here, which must not be caught as an error below.
  await getUserId();
  const viewer = await getViewer(vendorId).catch((error): Viewer => {
    console.error("The user could not be loaded", error);
    return { kind: "visitor" };
  });
  return viewer.kind === "user" && <ReportButton targetType="vendor" targetId={vendorId} />;
}
