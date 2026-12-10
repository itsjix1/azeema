import { getLegalMetadata, LegalPage } from "@/components/legal/legal-page";
import { privacy } from "@/lib/legal/privacy";

export const generateMetadata = () => getLegalMetadata("privacy", privacy);

export default function PrivacyPage() {
  return <LegalPage name="privacy" document={privacy} />;
}
