import { ImageUploader } from "@/components/vendor/image-uploader";

// Only exists while tests/image-uploader.test.mjs runs, see next.config.ts.
export default function ImageUploaderTestPage() {
  return (
    <main className="p-4">
      <ImageUploader vendorId="22222222-2222-2222-2222-222222222222" initialImages={[]} />
    </main>
  );
}
