import { SiteHeader } from "@/components/site-header";

export default function ExploreLayout({ children }: LayoutProps<"/[locale]/explore">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:py-10">
        {children}
      </main>
    </>
  );
}
