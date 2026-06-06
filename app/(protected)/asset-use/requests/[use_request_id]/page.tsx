import { AssetUseDetailPage } from "@/components/asset-use/asset-use-detail-page";

type PageProps = {
  params: Promise<{
    use_request_id: string;
  }>;
};

export default async function AssetUseRequestDetailRoute({ params }: PageProps) {
  const { use_request_id } = await params;
  return <AssetUseDetailPage useRequestId={use_request_id} />;
}
