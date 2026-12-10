import { getLegalMetadata, LegalPage } from "@/components/legal/legal-page";
import { terms } from "@/lib/legal/terms";

export const generateMetadata = () => getLegalMetadata("terms", terms);

export default function TermsPage() {
  return <LegalPage name="terms" document={terms} />;
}
