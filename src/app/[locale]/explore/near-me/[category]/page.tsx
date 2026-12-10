import { getNearMetadata, NearPage } from "@/components/explore/near-page";

type Props = PageProps<"/[locale]/explore/near-me/[category]">;

export const generateMetadata = () => getNearMetadata();

export default function Page({ params, searchParams }: Props) {
  return <NearPage params={params} searchParams={searchParams} />;
}
