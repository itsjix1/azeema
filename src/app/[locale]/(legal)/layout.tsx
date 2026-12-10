import { SiteHeader } from "@/components/site-header";

export default function LegalLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
