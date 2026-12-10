import { CityPage, getCityMetadata } from "@/components/explore/city-page";

type Props = PageProps<"/[locale]/explore/[city]/[category]">;

export const generateMetadata = ({ params }: Props) => getCityMetadata(params);

export default function Page({ params, searchParams }: Props) {
  return <CityPage params={params} searchParams={searchParams} />;
}
