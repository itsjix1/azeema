import { SiteHeader } from "@/components/site-header";

export default function VendorsLayout({ children }: LayoutProps<"/[locale]/vendors">) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
